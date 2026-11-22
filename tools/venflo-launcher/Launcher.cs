// Thin Windows launcher for scripts/dev.ps1.
//
// Built by build.ps1 into "VenFlo Dev.exe" in the repository root. It starts
// Windows PowerShell hidden, forwards any command-line arguments, and shows a
// message box if the script fails (for example when the backend venv is missing).

using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Windows.Forms;

internal static class VenFloDevLauncher
{
    [STAThread]
    private static int Main(string[] args)
    {
        try
        {
            string script = FindScript();
            if (script == null)
            {
                ShowError(
                    "Could not find scripts\\dev.ps1.\n\n" +
                    "Keep VenFlo Dev.exe inside the VenFlo repository " +
                    "(next to the scripts folder) and try again.");
                return 1;
            }

            string powershell = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.System),
                @"WindowsPowerShell\v1.0\powershell.exe");

            string repoRoot = Directory.GetParent(Path.GetDirectoryName(script)).FullName;

            var startInfo = new ProcessStartInfo();
            startInfo.FileName = powershell;
            startInfo.Arguments =
                "-NoProfile -ExecutionPolicy Bypass -File " +
                Quote(script) + JoinArguments(args);
            startInfo.WorkingDirectory = repoRoot;
            startInfo.UseShellExecute = false;
            startInfo.CreateNoWindow = true;
            startInfo.RedirectStandardOutput = true;
            startInfo.RedirectStandardError = true;

            var stdout = new StringBuilder();
            var stderr = new StringBuilder();

            using (var process = new Process())
            {
                process.StartInfo = startInfo;
                process.OutputDataReceived += delegate(object sender, DataReceivedEventArgs e)
                {
                    if (e.Data != null) stdout.AppendLine(e.Data);
                };
                process.ErrorDataReceived += delegate(object sender, DataReceivedEventArgs e)
                {
                    if (e.Data != null) stderr.AppendLine(e.Data);
                };

                process.Start();
                process.BeginOutputReadLine();
                process.BeginErrorReadLine();
                process.WaitForExit();

                if (process.ExitCode != 0)
                {
                    string detail = stderr.ToString().Trim();
                    if (detail.Length == 0) detail = stdout.ToString().Trim();
                    if (detail.Length == 0) detail = "The launcher exited with code " + process.ExitCode + ".";

                    ShowError(detail);
                }

                return process.ExitCode;
            }
        }
        catch (Exception ex)
        {
            ShowError(ex.Message);
            return 1;
        }
    }

    // Look for scripts\dev.ps1 next to the executable, then in parent folders,
    // so the exe keeps working when it sits in the repo root or a tools folder.
    private static string FindScript()
    {
        DirectoryInfo dir = new DirectoryInfo(AppDomain.CurrentDomain.BaseDirectory);

        for (int depth = 0; depth < 4 && dir != null; depth++)
        {
            string candidate = Path.Combine(dir.FullName, "scripts", "dev.ps1");
            if (File.Exists(candidate)) return candidate;
            dir = dir.Parent;
        }

        return null;
    }

    private static string Quote(string value)
    {
        return "\"" + value.Replace("\"", "\\\"") + "\"";
    }

    private static string JoinArguments(string[] args)
    {
        var builder = new StringBuilder();
        foreach (string arg in args)
        {
            builder.Append(' ').Append(Quote(arg));
        }
        return builder.ToString();
    }

    private static void ShowError(string message)
    {
        MessageBox.Show(message, "VenFlo Dev", MessageBoxButtons.OK, MessageBoxIcon.Error);
    }
}
