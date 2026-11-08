// What the old /settings address shows when the Configuration app isn't installed (the apps are chosen by scripts/install.ps1).
const NOTE = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Configuration is not installed</title><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="font-family: system-ui, sans-serif; max-width: 40rem; margin: 3rem auto; padding: 0 1rem; line-height: 1.5">
<h1>Configuration is not installed</h1>
<p>The settings live in PowerLoom Configuration, which was not chosen at installation.</p>
<p>Connect the AI providers with <code>pwsh scripts/Set-AiProviders.ps1</code>, change other settings through the MCP tools, or run <code>pwsh scripts/install.ps1</code> again with <code>config</code> in <code>-Apps</code> to install it.</p>
<p><a href="/dashboard">Back to the dashboard</a></p>
</body>
</html>
`;

export function configurationNotInstalledPage(): Response {
  return new Response(NOTE, { status: 404, headers: { "content-type": "text/html; charset=utf-8" } });
}
