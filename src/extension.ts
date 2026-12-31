import {ChildProcess, execFile, spawn} from "child_process";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as vscode from "vscode";

interface claspCommand{cmd:string; args: string[]; source: string}

// no shell is generally better for execFile, but on Windows there's no .exe file to call for
// clasp. It's just batch text file clasp.cmd which needs Windows command shell to be read.
// so basically this var is true if on windows, false if on mac or linux because of windows needing
// the shell option enabled due to: https://nodejs.org/en/blog/vulnerability/april-2024-security-releases-2
const isWindows = process.platform === "win32";

let extensionIsRunning = false;

let extensionPath: string;
let outputChannel: vscode.OutputChannel;
let watchChildProcess: ChildProcess | null = null;
let watchStatusBarItem: vscode.StatusBarItem;

function requireWorkspaceRoot(): string | undefined 
{
    let cwd = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    if(!cwd)
    {
        vscode.window.showErrorMessage("Open a workspace folder!");
        return undefined;
    }

    // explanation of regular expression: /^[a-z]:/
    // 1. /.../ regex
    // 2. ^ checks beginning of string
    // 3. [a-z] checks if character is lowercase a to z
    // 4. : checks for colon symbol after letter

    // so all together /^[a-z]:/ is a regex for checking the drive letter on Windows specifically
    // because your code editor may send a lower case drive letter to @google/clasp when it wants
    // an uppercase one. So c: (will cause errors) instead of C: (will not cause errors)
    if(isWindows && /^[a-z]:/.test(cwd)){cwd = cwd[0].toUpperCase() + cwd.slice(1);}
    return cwd;
}

function requireClaspConfigs(): string | undefined
{
    const cwd = requireWorkspaceRoot();
    if(!cwd) return undefined;

    if(!fs.existsSync(path.join(cwd, ".clasp.json")))
    {
        vscode.window.showErrorMessage( "Missing .clasp.json in workspace root: ${cwd}!" + 
                                        "Please create or link a Google Apps Script project first.");
        return undefined;
    }
    return cwd;
}

// activate is called when folder that has .clasp.json is open
// tied to activationEvents in package.json
export function activate(context: vscode.ExtensionContext)
{
    // saves path where this extension is installed on the user's computer
    extensionPath = context.extensionPath;
    // make ScriptBridge tab in output panel to send clasp logs to
    outputChannel = vscode.window.createOutputChannel("ScriptBridge");

    // creates status bar toggle on left side at priority 100
    watchStatusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
    watchStatusBarItem.command = "scriptbridge.toggleWatch";
    updateStatusBar(false);
    watchStatusBarItem.show();

    // register commands from package.json
    context.subscriptions.push
    (
        vscode.commands.registerCommand("scriptbridge.generateClaspIgnore", () => generateDefaultClaspIgnore()),
        vscode.commands.registerCommand("scriptbridge.push", () => runClaspCommand("push")),
        vscode.commands.registerCommand("scriptbridge.pull", () => runClaspCommand("pull")),
        vscode.commands.registerCommand("scriptbridge.open", () => runClaspCommand("open-script")),
        vscode.commands.registerCommand("scriptbridge.toggleWatch", () => toggleWatch()),
        watchStatusBarItem,
        outputChannel
    );
    promptMissingClaspIgnore(context);
}

// check for .claspignore file and ask user if they want to autogenerate it or not
async function promptMissingClaspIgnore(context: vscode.ExtensionContext) 
{
    const cwd = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    if(!cwd) return;

    const claspIgnorePath = path.join(cwd, ".claspignore");
    const dontAskAgain = "scriptbridge.disableClaspIgnorePrompt";

    if(fs.existsSync(claspIgnorePath) || context.workspaceState.get<boolean>(dontAskAgain)){return;}
    const choice = await vscode.window.showInformationMessage
    (
        ".claspignore file not found. Create a default .claspignore to prevent pushing unnecessary config/dep files?",
        "Generate .claspignore file",
        "Don't Ask Again"
    );

    // if so (re)generate the file based on defaults 
    if(choice === "Generate .claspignore file"){await generateDefaultClaspIgnore();}
    // if not check to see if they exited normally or exited after saying "don't ask again"
    else if(choice === "Don't Ask Again"){await context.workspaceState.update(dontAskAgain, true);}
}

// .claspignore file is needed to prevent hundreds of unneeded dependencies/configs from being synced
async function generateDefaultClaspIgnore()
{
    const cwd = requireWorkspaceRoot();
    if(!cwd) return;

    const targetPath = path.join(cwd, ".claspignore");
    const defaultClaspIgnore = 
    `# Ignores all files/folders EXCEPT:
    **/**
    # mandatory Google Apps Script project manifest
    !appsscript.json

    # any google appsscript files
    !**/*.gs

    # any javascript files (note: clasp converts .js to .gs on push)
    !**/*.js

    # any typescript files (note: clasp converts .ts to .gs on push)
    !**/*.ts

    # any html template files for Google Apps Script Web Apps, custom sidebars, etc
    !**/*.html
    
    # **************************************************************************************************#
    # If you want to include any file types or specific files, add them to the list above               #
    # Remember! clasp uses anymatch glob rules meaning that priority order is bottom to top             #
    # Whatever rules you write below will override the rules you wrote above. For ex, this              #
    # is why we can INCLUDE all .js files above but at the same time EXCLUDE the specific .js           #
    # files in the node_modules folder below.                                                           #
    #                                                                                                   #
    # This .claspignore file ignores all files except for the whitelisted ones above, but below are     #
    # the files that we want to ENSURE are def excluded from push/pull. (i.e. deps, configs, etc).      #
    #                                                                                                   #
    # Note: A missing .claspignore file is not the end of the world since the official docs say that    #
    # if one is not present, then it will auto default to the logic that this extension's .claspignore  #
    # file was taken from before I modified it to exclude the 4 .json files at the bottom               #
    # https://github.com/google/clasp/blob/master/README.md#ignore-file-claspignore                     #
    # **************************************************************************************************#
    
    # 3rd party npm packages that contain your project's locally stored clasp dependencies
    node_modules/**

    # git metadata (if git is being used)
    .git/**

    # Either your custom file or apenara.gas-intellisense's (Google Apps Script IntelliSense)
    # auto generated one. Regardless of which, this is your js language server config
    jsconfig.json

    # Your project's local typescript compiler options
    tsconfig.json

    # Your project's local main configs
    package.json

    # Your auto-generated locked package info derived from package.json
    # Exists for deterministic and consistent distribution of project setup 
    # for safety, reliability, and fast installation across diff environments
    package-lock.json`;

    fs.writeFileSync(targetPath, defaultClaspIgnore, "utf8");
    const textdoc = await vscode.workspace.openTextDocument(targetPath);
    await vscode.window.showTextDocument(textdoc);
    vscode.window.showInformationMessage("Created .claspignore");
}

// To help out with that crossplatform execFile call while also silencing any [DEP0190] DeprecationWarning
// messages, we use a separate function specifically for executing the clasp command
function executeClaspCommand(   cmd: string,
                                args: string[],
                                options: {cwd?: string; timeout?: number},
                                callback: (err: Error | null, stdout: string, stderr: string) => void)
{
    // node has problems with accepting shell input
    const needsWindowsShell = isWindows && cmd !== "node";
    if(needsWindowsShell){execFile(`${cmd} ${args.join(" ")}`.trim(), [], {...options, shell: true}, callback);}
    else{execFile(cmd, args, {...options, shell: false}, callback);}
}


// if clasp is installed and available for use, resolve Promise of clasp command via whatever version of clasp
// is globally available on computer; if not, default to the @google/clasp package bundled with this extension
// not async despite Promise because of execFile
function resolveClaspCommand(): Promise<claspCommand>
{
    return new Promise<claspCommand>((resolve) => 
    {
        // check for clasp (version technically doesn't matter for the purposes of this,
        // it's just the fastest and most simple way is all)
        executeClaspCommand("clasp", ["--version"], {}, (error) => 
        {
            // error = null (aka no error) means that clasp is installed and available for use
            if(!error)
            {
                resolve({cmd: "clasp", args: [], source: "system/global"});
            }
            else    // fallback for missing directories if clasp isn't found
            {
                const dependencyBundle = path.join(extensionPath, "out", "clasp-cli.mjs");
                // (
                //     extensionPath,
                //     "node_modules",
                //     "@google",
                //     "clasp",
                //     "build",
                //     "src",
                //     "index.js"
                // );

                resolve({cmd: "node", args: [dependencyBundle], source: "bundled clasp fallback"});
            }
        });
    // auto log which clasp binary was resolved in the end, the system/global or the fallback
    }).then((resolution: claspCommand) => 
        {
            outputChannel.appendLine(`[resolveClaspCommand] Using ${resolution.source}: 
                                    ${resolution.cmd} ${resolution.args.join(" ")}`.trim());
            return resolution;
        });
}

function getGoogleAccountInfo(cwd: string): string | undefined
{
    const potentialPaths = 
        // check for local .clasprc.json file that clasp saves client cred to
        [path.join(cwd, "clasprc.json"), 
        // THEN if no local .clasprc.json can be found, search for it at global lvl
        path.join(os.homedir(), "clasprc.json")];

    for(const loginDataPath of potentialPaths)
    {
        if(!fs.existsSync(loginDataPath)) continue;
        try
        {
            const data = JSON.parse(fs.readFileSync(loginDataPath, "utf8"));
            const email = data?.email || data?.tokens?.default?.email || data?.token.email;
            if(typeof email === "string" && email.length > 0){return email;}
        }
        catch
        {
            // technically isn't needed here since this is the end of the loop, I just
            // added it for visual reasons because the empty catch looked a little lonely
            continue;
        }
    }

    return undefined;
}

function handleClaspLoginError( subcommand: string, 
                                errorMsg: string, 
                                autoTimeout: boolean, 
                                cwd: string, 
                                cmd: string, 
                                args: string[])
{
    // first check for keywords related to Google Apps Script API being disabled for the logged in account
    if( errorMsg.includes("apps script api") || 
        errorMsg.includes("usersettings") ||
        errorMsg.includes("has not enabled"))
    {
        const accountInfo = getGoogleAccountInfo(cwd);
        const accountEmail = accountInfo 
            // let user know the email addresse associated with the account 
            // in case they just accidentally logged in with the wrong one
            ? `(${accountInfo})`
            // failsafe for "we are logged in but can't retrieve email address info because project's
            // .clasprc.json file usually only contains OAuth tokens, not often email info"
            : "the current Google account";
        const accountErrorMsg = 
            `Google Apps Script API is disabled for ${accountEmail}. ` + 
            "Enable it at the linked button below and try again.";
        
        vscode.window.showErrorMessage(accountErrorMsg, "Open Google Apps Script Settings")
            .then((choice) => 
            {
                if(choice === "Open Google Apps Script Settings")
                {vscode.env.openExternal(vscode.Uri.parse("https://script.google.com/home/usersettings"))}
            });
        return;
    }
    // then if login failed, check for keywords that mention any missing login/cred info
    else if( errorMsg.includes("login") || 
        errorMsg.includes("credentials") || 
        // or for expired OAuth token (invalid_grant)
        errorMsg.includes("invalid_grant") || 
        errorMsg.includes("token") ||
        // or if timeout force terminated the process (error.killed) 
        autoTimeout)
    {
        // if it finds a problem, make a window with a button that takes you to a terminal login
        vscode.window
        .showErrorMessage(  `${subcommand} failed or timed out. You may need to log in.`,
                            "Enter Login Credentials")
        .then((choice) => 
        {
            // open a terminal session for login
            if(choice === "Enter Login Credentials")
            {
                const terminal = vscode.window.createTerminal("Google clasp Login");
                terminal.show();
                // create a string based on which clasp is being used (checked in resolveClaspCommand)
                // and send it for a login request
                terminal.sendText(`${cmd} ${args.map((a) => `"${a}"`).join(' ')} login`.trim());
            }
        });
        return;
    }
    // if error is caused by anything else other than timeout, print this
    else{vscode.window.showErrorMessage(`clasp ${subcommand} failed. Check ScriptBridge output.`);}
}

// where our push, pull, and open commands get sent to
async function runClaspCommand(subcommand: string) 
{
    if(extensionIsRunning)
    {
        vscode.window.showWarningMessage("A clasp command is already running right now." +
                                        " Please wait for it to finish first before sending another.");
        return;
    }

    // the optional --watch flag automatically pushes any work saved here with the connected 
    // Google Drive Storage, trying to push/pull during that could be dangerous
    if(watchChildProcess && (subcommand === "push" || subcommand === "pull"))
    {
        vscode.window.showWarningMessage("Please stop ScriptBridge Watch first before running push or pull manually.");
        return;
    }

    const cwd = requireClaspConfigs();
    if(!cwd){return;}

    // try/catch for any unexpected async errors
    try 
    {
        // setting to true to LOCK new commands from being sent on an accidental double-click or something
        extensionIsRunning = true;

        // show ScriptBridge output panel tab
        outputChannel.show(true);

        // figure out which clasp is being used
        const {cmd, args} = await resolveClaspCommand();
        outputChannel.appendLine(`> clasp ${subcommand}`);

        // default 30sec timeout in case of clasp waiting on OAuth login
        const timeoutInSec = vscode.workspace.getConfiguration("scriptbridge").get<number>("timeoutInSeconds", 30);
        // convert sec into millisec for execFile param. if <= 0, then undefined and autotimeout will be disabled
        const timeoutInMilliseconds = timeoutInSec > 0 ? timeoutInSec * 1000 : undefined;

        // now lets try to run our given clasp command
        executeClaspCommand(cmd, [...args, subcommand], {cwd, timeout: timeoutInMilliseconds}, (error, stdout, stderr) => 
        {
            // UNLOCK extensions from running new commands and send any log data to output channel
            extensionIsRunning = false;
            if(stdout) outputChannel.appendLine(stdout);
            if(stderr) outputChannel.appendLine(stderr);

            if(error)
            {
                // removing any case sensitivity before sending error message(s)
                handleClaspLoginError(  `clasp ${subcommand}`, 
                                        `${stderr} ${error.message}`.toLowerCase(), 
                                        Boolean(error), 
                                        cwd, 
                                        cmd, 
                                        args);
            }
            else
            {
                if(subcommand === "open-script")
                {
                    // https://script.google.com/<scriptId>/edit
                    const url = stdout.match(/https:\/\/script\.google\.com\/\S+/);
                    if(url){vscode.env.openExternal(vscode.Uri.parse(url[0]));}
                    else
                    {
                        try 
                        {
                            // let's make sure we have the file that actually matches our scriptId before opening it
                            const claspConfigFile = JSON.parse(fs.readFileSync(path.join(cwd, ".clasp.json"), "utf8"));
                            if(claspConfigFile?.scriptId)
                            {
                                vscode.env.openExternal
                                    (vscode.Uri.parse(`https://script.google.com/d/${claspConfigFile.scriptId}/edit`))
                            }
                        }
                        catch (error){/*Ignore if .clasp.json cannot be parsed*/}
                    }
                }
                // if no errors, send success toast msg
                vscode.window.showInformationMessage(`clasp ${subcommand} succeeded.`);
            }
        });
    }
    catch (error) 
    {
        //when exception is caught, UNLOCK extension from running new commands
        extensionIsRunning = false;
        outputChannel.appendLine(`[ERROR] ${error instanceof Error ? error.message : String(error)}`);
        vscode.window.showErrorMessage(`Unexpected error from clasp ${subcommand}!`);
    }
}

// the way we stop watching the child process depends on if the os is Windows or not
function stopWatchChildProcess()
{
    if(!watchChildProcess) return;

    // if Windows then child process must be killed by pid to avoid 
    // accidentally killing shell while leaving child process running
    if(isWindows && watchChildProcess.pid){execFile("taskkill", ["/pid", String(watchChildProcess.pid), "/f", "/t"]);}
    // if mac/linux just kill the process normally
    else{watchChildProcess.kill()};

    watchChildProcess = null;
    updateStatusBar(false);
}

// for spawning running background process that watches for save updates and auto pushes them to cloud
function spawnClaspWatch(cmd: string, args: string[], cwd: string): ChildProcess
{
    const needsWindowsShell = isWindows && cmd !== "node";
    if(needsWindowsShell){return spawn(`${cmd} ${args.join(" ")}`.trim(), [], {cwd, shell: true});}
    return spawn(cmd, args, {cwd, shell:false});
}

// toggles watchChildProcess on and off for our autosync with google cloud
async function toggleWatch() 
{
    // if on, turn off watching for saves and auto pushing
    if(watchChildProcess)
    {
        // for Windows specifically:
        // spawn has to create a shell to wrap around the child process if .kill() is 
        // called, it runs the risk of killing only the shell while leaving the child alive
        stopWatchChildProcess();
        outputChannel.appendLine("> Stopped clasp push --watch");
        return;
    }

    if(extensionIsRunning)
    {
        vscode.window.showWarningMessage(   "Please wait for current clasp command to finish" + 
                                            "execution before starting a new watch process");
        return;
    }

    const cwd = requireClaspConfigs();
    if(!cwd) return;

    try 
    {
        // if OFF, turn watch process for auto pushing saved work ON and show log data
        outputChannel.show(true);
        const{cmd, args} = await resolveClaspCommand();
        outputChannel.appendLine("> Starting clasp push --watch");
        watchChildProcess = spawnClaspWatch(cmd, [...args, "push", "--watch"], cwd);

        // animate status bar icon so we know its not frozen since
        // watchChildProcess is a running background process
        updateStatusBar(true);

        let watchChildStderr = "";
    
        // send the stdout/stderr msgs to output channel
        watchChildProcess.stdout?.on("data", (data) => 
        {
            const msg = data.toString();
            watchChildStderr += msg;
            outputChannel.append(msg);
        });
        watchChildProcess.stderr?.on("data", (data) => outputChannel.append(data.toString()));
        
        // if our background process exits for any reason, reset its state to null
        watchChildProcess.on("close", (close) => 
        {
            const previouslyOn = watchChildProcess !== null;
            watchChildProcess = null;
            updateStatusBar(false);

            const stderrNoCaseSensitivity = watchChildStderr.toLowerCase();
            const err = stderrNoCaseSensitivity.includes("no credentials") ||
                        stderrNoCaseSensitivity.includes("not logged in") ||
                        stderrNoCaseSensitivity.includes("invalid_grant") ||
                        stderrNoCaseSensitivity.includes("apps script api");

            // if clasp exited unexpectedly with an error and not from user input
            if(previouslyOn && ((close !== 0 && close !== null) || err))
            {
                handleClaspLoginError("clasp push --watch", watchChildStderr, false, cwd, cmd, args);
            }
        });
    } 
    catch (error) 
    {
        watchChildProcess = null;
        updateStatusBar(false);
        outputChannel.appendLine(`[ERROR] ${error instanceof Error ? error.message : String(error)}`);
        vscode.window.showErrorMessage("Failed to start clasp push --watch");
    }
}

// update the state of the status bar to match when your saved work is being auto pushed to the cloud
function updateStatusBar(isWatching: boolean)
{
    if(isWatching) 
    {
        // Added color change for extra differentiation in case of workbench.reduceMotion being ON
        watchStatusBarItem.backgroundColor = new vscode.ThemeColor("statusBarItem.warningBackground");
        // Note: if workbench.reduceMotion in settings.json is ON, animation may not be seen
        watchStatusBarItem.text = "$(eye~pulse) ScriptBridge: Watching for Saved Updates";
        watchStatusBarItem.tooltip = "Click to stop clasp push --watch";
    }
    else
    {
        watchStatusBarItem.backgroundColor = undefined;
        watchStatusBarItem.text = "$(eye-closed) ScriptBridge: NOT Watching";
        watchStatusBarItem.tooltip = "Click to start clasp push --watch";
    }
}

// we don't want to leave our watch process hanging and trying 
// to sync your work with google when its not supposed to be on
export function deactivate()
{
    stopWatchChildProcess();
}