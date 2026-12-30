# Security policy

## Supported versions

Code Walkthrough is pre-1.0: only the latest `0.x` release receives fixes

## Reporting a vulnerability

Do not open a public issue. Report it privately through GitHub's security advisories:
<https://github.com/avi12/ide-code-walkthrough/security/advisories/new>

Expect an acknowledgement within a week

## Scope

The plugins run coding agents on your machine, read the files of the project you have open, and keep API keys in the
IDE's secret storage. The sign-ins to Microsoft Copilot and to the voices' sites are files in `~/.ide-code-walkthrough`,
encrypted with a key your system's keyring keeps (on Windows a file sealed to your account; on a Linux desktop without a
keyring, a file only you can read). In scope:

- Anything that lets a web page, another machine or a crafted project run commands, read files outside the project,
  or read a stored token
- A token or secret written to a log, a notification, an error message or a file
- The local bridges (PADE, the Visual Studio host) accepting a connection or message they should refuse
