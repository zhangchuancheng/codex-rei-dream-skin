# Wallpaper startup repair checkpoint

Date: 2026-10-21

Status: automatic wallpaper restoration passed both actual native Quit routes on 2026-10-21. This is restart-based recovery, not immediate wallpaper rendering on the first ordinary launch.

## Current runtime state

- Automatic helper is running (watcher PID 27424 during both acceptance tests). The local `disabled` marker was removed by the user.
- Scheduled task `Codex Dream Skin Auto Background` still points to `auto-background-host.exe`.
- Current wallpaper assets and chosen theme have not been replaced.
- The earlier attempted command to resume the task was rejected with `blocked by policy`. The user subsequently ran the supplied command manually and confirmed completion. No bypass was used.
- The recurring logon task is enabled and running. Its logon trigger is enabled. Windows logoff/reboot itself was not part of this acceptance test.
- The temporary `Codex Dream Skin Route Verification` task was removed after both tests completed; the normal background task remains.

## Changes

- `native-process.ps1`: wait only for the direct launcher process; inherited log handles no longer hold completion open. Preserve native exit status and UTF-8 diagnostics.
- `auto-background.ps1`: bind a healthy CDP listener to the only live main process; reconcile same-package duplicates; bind failure suspension to process identity; wait for a stable launch; recheck visibility before restarting; require independent renderer verification.
- `decision.ps1`: a second process cannot be considered healthy based on another process's CDP connection.
- `engine/scripts/start-dream-skin.ps1`: optional `DirectLaunch` uses the validated Store executable directly and avoids an intermediate ordinary profile from package activation. Ordinary manual engine usage retains its existing behavior.
- `auto-background-host.cs` / `.exe`: independent GUI host; optional `verify-route` mode runs the bounded acceptance helper once.
- `verify-route.ps1`: records process exit, CDP disappearance, watcher survival, normal registered-app reopening, unique CDP ownership, new browser session, renderer verification, and a screenshot. This helper does not itself click native menu items.
- Removed the previous generic programmatic reopen test from the watcher; it was not equivalent to the requested native Quit routes.

## Completed checks

- PowerShell parse checks passed for the modified launcher and watcher, and new route helper.
- Decision regression: 9 cases passed, including duplicate profiles and respecting manual pause/window close.
- Native result regression: exit 0 and exit 7 and stdout/stderr markers passed.
- Child-process regression: inherited-handle descendants remained alive for 8 seconds while the caller returned in 0.420 and 0.178 seconds; 128 KiB parent output retained; Chinese UTF-8 diagnostics passed.
- GUI host compiled successfully with .NET Framework csc.
- Read-only second-agent review confirmed that actual tray Exit uses app.quit and File Quit uses Electron's quit role; CloseMainWindow is not an acceptance substitute.

## Completed native acceptance

1. After the user resumed the helper, the restored wallpaper was visually inspected.
2. File -> Exit ChatGPT was clicked through the actual displayed menu using the Windows computer-use API. The original app exited completely. `file-quit-result.json` passed at 09:28:35 Asia/Shanghai; `file-quit-restored.png` was visually inspected.
3. The user opened the tray context menu because the tool did not expose the Windows taskbar as a target. Its actual Exit item was then observed and clicked through computer-use. `tray-exit-result.json` passed at 09:38:44 Asia/Shanghai; `tray-exit-restored.png` was visually inspected.
4. Both tests confirmed: all main processes and CDP listener disappeared on native Quit, the same watcher survived, ordinary registered-app launch succeeded, a new browser session appeared, the only visible main owned CDP, and independent renderer verification passed for theme `rei-crimson-ice-v2`.

## User-visible limitation

Opening through the ordinary registered application first shows the plain interface. The watcher then restarts it once with the required Dream Skin parameters and restores the wallpaper. The observed restore and verification interval was about one minute. Eliminating that intermediate restart would require a different startup-entry design and has not been implemented or promised.

## Backups

- `auto-background.ps1.before-session-fix`
- `start-dream-skin.ps1.before-direct-launch`
- `reopen-test.request.cancelled`
