# ScriptBridge for clasp
### Disclaimer
This is an independent, unofficial open-source extension and is not affiliated with, endorsed, or sponsored by Google;
an Unofficial Code-OSS (VS Code / VSCodium) Bridge for [Google Apps Script `clasp`](https://github.com/google/clasp). Portions of this extension's code and documentation were developed with AI assistance from Google Search's AI Mode (backed by Gemini) for things like syntax checking, documentation verification, and workflow organization. All parts of the code and documentation for ScriptBridge were written, reviewed, tested, and verified by me. No AI had direct access to anything written or published for this extension.
<br>
<br>

## Features
- **Status Bar Watch Toggle:** Start/Stop `clasp push --watch` from status bar button.   
    
    > **Note:** When activated, this process continuously *watches* your files and automatically pushes any saved changes to Google Cloud. Meaning that, as long as you have it on, you cannot manually ``Pull`` or ``Push`` with ScriptBridge for clasp via the Command Palette as these clasp commands will be blocked. It also means that if your code editor has Autosave enabled, **all** automatically saved changes will immediately trigger a push to Google Cloud.


- **Command Palette Commands:**
    - ScriptBridge Push: `clasp push`  
    Manual push from local project to Google Cloud, will NOT work during active file watching   

    - ScriptBridge Pull: `clasp pull`   
    Manual pull from Google Cloud to local project, will NOT work during active file watching
    - ScriptBridge Open in Browser: `clasp open-script` 
    Opens to your Apps Script editor webpage directly in your default browser
    - ScriptBridge Toggle Push Watch: `clasp push --watch`  
    Command Palette version of Watch Toggle button explained above
    - ScriptBridge Generate Default `.claspignore`:
    Auto-prompts when `.claspignore` file is missing but you can also manually regenerate the file from this Command Palette Command

- **Zero-Config Fallback:** Uses whatever `clasp` binaries you have installed, but if none are found, it automatically falls back to the `@google/clasp` package that is bundled with this extension.

    <br>
    <br>
## Prerequisites & Setup
If you forget any of these steps, don't worry! There are failsafes in place to tell you what to do if you are missing something.

1. **Enable Google Apps Script API:**   
Visit [Google Apps Script User Settings](https://script.google.com/home/usersettings) and toggle **Google Apps Script API** to **On**  
![Enable Google Apps Script API](https://user-images.githubusercontent.com/744973/54870967-a9135780-4d6a-11e9-991c-9f57a508bdf0.gif) 

2. **Create a `.clasp.json` file in your workspace's root folder:** 
```json
{
    "scriptId": "Put your Google Apps Script id from your project settings here",
    "rootDir": "src"
}
```    
> **Note:** The name of the rootDir folder is arbitrary and can be whatever you want other than `"src"`. However, you *should* include a root directory for your Apps Script specific files that is at least one level deeper than just the base level of your workspace. The reason being that Apps Script files are technically of type `.gs`, but in actuality are of type `.js`. As a result, `clasp push` and `clasp push --watch` will convert any `.js` files into `.gs` upon upload.    
>
> But `clasp pull`, on the other hand, will pull any uploaded files down as `.js`. When this happens, any `clasp push` commands afterwards will fail to execute because to `clasp`, it looks like you are sending two files named `Filename.gs` to it. This creates a filename conflict on the server side that doesn't exist locally.    
> 
> So for this reason, it's recommended to keep your files as `.js` locally and just allow `clasp push` to handle automatically converting them to `.gs` files. In addition to this (and to circle back to why having the rootDir be set to anything other than the workspace's root folder), having a folder dedicated to Apps Script specific `.js` files helps to differentiate them from any other `.js` files that may be in your project such as helper `.js` files that you may not necessarily want to push to the cloud.

3. **Log in via clasp's built-in Google OAuth:**    
Run any sync command (`push`, `pull`, or `watch`); it will cause **"No credentials found"** error. This in turn causes an error prompt to pop up that says "Enter Login Credentials".  

    Clicking that button will open your browser to a Google OAuth 2.0 consent page titled **"clasp – The Apps Script CLI wants additional access to your Google Account"** with several optional permission checkboxes.

    You do ***not*** need to check all boxes or grant access to your personal Google Drive files to use ScriptBridge for clasp.

---  

| ScriptBridge Feature | Required Checkbox on Google's OAuth Screen | Optional Permissions that are okay to leave Unchecked |
| :--- | :--- | :--- |
| **`Push`**, **`Pull`**, & **`Watch`** | "Create and update Google Apps Script projects" (`script.projects`) — **Required** | All other checkboxes |
| **`Open in Browser`** | **None** (opens the script URL directly in your browser) | All checkboxes |
| **`Generate .claspignore`** | **None** (local file operation only) | All checkboxes |     
    
---  


### **How this was verified:** 
I used [`@google/clasp`](https://github.com/google/clasp/tree/master)'s command source code [`src/core/files.ts`](https://github.com/google/clasp/blob/master/src/core/files.ts) (which is compiled as `node_modules\@google\clasp\build\src\core\files.js` in this extension's bundled npm package) to verify what each `clasp` command calls. 

- `clasp pull` → `fetchRemote` → [`googleapis.script.projects.getContent`](https://developers.google.com/apps-script/api/reference/rest/v1/projects/getContent)    
 
    Per Google's official [`projects.getContent` documentation on Authorization Scopes](https://developers.google.com/apps-script/api/reference/rest/v1/projects/getContent#authorization-scopes), this endpoint only requires **one** of the following OAuth scopes:
    - `https://www.googleapis.com/auth/script.projects` 
    - `https://www.googleapis.com/auth/script.projects.readonly`
- `clasp push` (including `--watch`, the auto pusher) → [`googleapis.script.projects.updateContent`](https://developers.google.com/apps-script/api/reference/rest/v1/projects/updateContent)    
    
    Per Google's official [`projects.updateContent` documentation on Authorization Scopes](https://developers.google.com/apps-script/api/reference/rest/v1/projects/updateContent#authorization-scopes), this endpoint only requires the following OAuth scope:
    - `https://www.googleapis.com/auth/script.projects`



<br>
<br>

## Additional Information
    
**C**ommand **L**ine **A**pps **S**cript **P**rojects (clasp) does not need to be installed on your computer for this extension to work due to it already bundling `@google/clasp` internally.  

Therefore all Command Palette Commands and the Status Bar Watch Toggle will work immediately upon installation without any further steps needed. However, if you want to use any `clasp` commands manually in a terminal, you will need to install `@google/clasp` separately on your computer. To do that, [follow the steps in the linked GitHub repo for clasp](https://github.com/google/clasp#install).

### Recommended Companion Extension(s)
If you would like to have "Zero-config IntelliSense, autocompletion, and snippets for Google Apps Script development in VS Code", consider installing [Google Apps Script IntelliSense](https://open-vsx.org/extension/apenara/gas-intellisense).  
Unique Identifier: `apenara.gas-intellisense`  

ScriptBridge for clasp has no affiliation with the above extension or its developer(s). I simply created ScriptBridge for clasp with it in mind because I didn't want to create an IntelliSense extension myself. That's all~    

> **Note:** `apenara.gas-intellisense`  will request to generate a `jsconfig.json` file if one is not already present. Doing so may create a warning that states **"No inputs were found in config file"** if your folder only contains `.gs` files. This happens despite the fact that `clasp push` converts all `.js` and `.ts` files to `.gs` upon uploading to Google Cloud and `.gs` files being the native Google Apps Script file format.  

To silence it, just add `"files": ["src/appsscript.json"]` (or whatever your rootDir is set to in `.clasp.json` if it is not `"src"`) to the `jsconfig.json` file that it generates as a top-level property *next  to* (not inside of) `"compilerOptions"`.

Example:
```json
{
  "compilerOptions": 
  {
    "target": "ES2024",
    "checkJs": false
  },
  "files": ["src/appsscript.json"]
}
```

### Known Issues
- **Running `clasp` Commands Manually in a Terminal While Watch Is Active:** ScriptBridge only blocks manual `Push` and `Pull` commands triggered through the extension itself. Currently, it cannot intercept commands typed in an external or integrated terminal.    
    
    - Therefore it is recommended that you avoid running commands such as `clasp pull` or `clasp push` in a terminal while **Watch** is enabled. Any files downloaded by `clasp pull` during an active Watch Process will be detected as local edits and immediately overwritten by an automatic push (or cause other concurrent API conflicts).  
    
    - Furthermore, any saved changes in `.clasp.json` or `.claspignore` made while Watch is running will not take effect until you toggle Watch off and back on.
- **Windows Symlinks / OneDrive Junctions (`Security Error: Content directory is a symlink`):** `@google/clasp` will block `clasp pull` if your project folder or any parent directory of it is an NTFS junction or symbolic link (e.g. OneDrive-redirected folders). Store your Apps Script projects in a standard local folder (e.g. `C:\Users\<YourName>\Projects\`).    
    - On Windows specifically, Code-OSS based code editors may pass workspace paths located in folders such as `Documents` to `@google/clasp` with a lowercase drive letter (e.g. `c:\Users\<YourName>\Documents\`). This causes `@google/clasp` to block any `clasp pull` requests due to the casing not matching the expected path for the filesystem (e.g. `C:\Users\<YourName>\Documents\`). As a result, `@google/clasp`'s `realpath` will incorrectly flag these Windows directories as NTFS junctions/symbolic links.   
        
    - To mitigate this, I included code for ScriptBridge to automatically capitalize the drive letter of a given Windows directory. However, this is the only form of mitigation I have included for this issue. If that same `Documents` folder, for instance, is redirected to OneDrive for autosyncing, it will still fail as normal. 

- **Remote Execution (`clasp run`) & Custom OAuth Scopes:** Writing Apps Script code that interacts with Google Sheets, Drive, Gmail, or other Workspace services works normally through `Push` and `Pull`. However, remotely executing functions from the terminal via `clasp run` — which requires custom Google Cloud Platform (GCP) credentials (`--creds`) and additional OAuth scopes (`--extra-scopes`) — is not supported in the current version of this extension.


### **Project Status:** 
This is an independent, solo-dev, open-source project provided as-is, with no guarantee of ongoing maintenance, support, or future feature updates. I might update it in the future, but if I do then there is no set schedule or timeline for it.    

However if I do get around to that, here are some updates I'd like to work on:
- Maybe something to auto setup a workspace from scratch?
- Adding more commands to the Command Palette
    - Integrating `clasp run` support most specifically
- Adding automatic cloud log tailing
- Creating a sidebar tab for ScriptBridge
- Probably adding something to auto silence that `jsconfig.json` warning noted above
- Terminal integration with extension and clasp CLI
    - At the very least, I want to remove the issues that running `clasp push` or `clasp pull` in terminal while the extension is running `clasp push --watch` causes
    