// Thin Windows launcher for scripts/dev.ps1.
//
// Built by build.ps1 into "VenFlo Dev.exe" in the repository root. It starts
// Windows PowerShell hidden, forwards any command-line arguments, and shows a
// message box if the script fails (for example when the backend venv is missing).
//
// When the zellij session is already running, a small dialog offers to attach to
// it, restart it cleanly, or stop it.

using System;
using System.Diagnostics;
using System.Drawing;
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

            bool confirmStop = false;

            // Only prompt when the launcher is double-clicked with no arguments.
            // Explicit switches (for example -Restart or -Stop) run directly.
            if (args.Length == 0 && SessionIsActive(powershell, script, repoRoot))
            {
                DialogResult choice = ShowSessionDialog();
                if (choice == DialogResult.Cancel)
                {
                    return 0;
                }
                if (choice == DialogResult.No)
                {
                    args = new string[] { "-Restart" };
                }
                else if (choice == DialogResult.Abort)
                {
                    args = new string[] { "-Stop" };
                    confirmStop = true;
                }
                // DialogResult.Yes (Attach) keeps args empty.
            }

            string stdout;
            string stderr;
            int exitCode = RunScript(powershell, script, repoRoot, args, out stdout, out stderr);

            if (exitCode != 0)
            {
                string detail = stderr.Trim();
                if (detail.Length == 0) detail = stdout.Trim();
                if (detail.Length == 0) detail = "The launcher exited with code " + exitCode + ".";

                ShowError(detail);
            }
            else if (confirmStop)
            {
                MessageBox.Show(
                    "VenFlo dev has been stopped.",
                    "VenFlo Dev",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Information);
            }

            return exitCode;
        }
        catch (Exception ex)
        {
            ShowError(ex.Message);
            return 1;
        }
    }

    private static bool SessionIsActive(string powershell, string script, string repoRoot)
    {
        try
        {
            string stdout;
            string stderr;
            int exitCode = RunScript(
                powershell, script, repoRoot, new string[] { "-State" }, out stdout, out stderr);

            if (exitCode != 0) return false;
            return string.Equals(stdout.Trim(), "active", StringComparison.OrdinalIgnoreCase);
        }
        catch
        {
            // If the state probe fails, fall through to the normal start path,
            // which will surface the real error.
            return false;
        }
    }

    private static int RunScript(
        string powershell,
        string script,
        string repoRoot,
        string[] args,
        out string stdout,
        out string stderr)
    {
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

        var stdoutBuilder = new StringBuilder();
        var stderrBuilder = new StringBuilder();

        using (var process = new Process())
        {
            process.StartInfo = startInfo;
            process.OutputDataReceived += delegate(object sender, DataReceivedEventArgs e)
            {
                if (e.Data != null) stdoutBuilder.AppendLine(e.Data);
            };
            process.ErrorDataReceived += delegate(object sender, DataReceivedEventArgs e)
            {
                if (e.Data != null) stderrBuilder.AppendLine(e.Data);
            };

            process.Start();
            process.BeginOutputReadLine();
            process.BeginErrorReadLine();
            process.WaitForExit();

            stdout = stdoutBuilder.ToString();
            stderr = stderrBuilder.ToString();
            return process.ExitCode;
        }
    }

    private static DialogResult ShowSessionDialog()
    {
        using (var form = new Form())
        {
            form.Text = "VenFlo Dev";
            form.FormBorderStyle = FormBorderStyle.FixedDialog;
            form.StartPosition = FormStartPosition.CenterScreen;
            form.ClientSize = new Size(430, 170);
            form.MaximizeBox = false;
            form.MinimizeBox = false;
            form.TopMost = true;
            form.ShowInTaskbar = true;

            try
            {
                form.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            }
            catch
            {
                // The icon is cosmetic; keep going if it cannot be loaded.
            }

            var message = new Label();
            message.Text =
                "The VenFlo dev session is already running.\n\n" +
                "Attach to it, restart it cleanly, or stop it.\n" +
                "Choose Restart if a server has stopped responding.";
            message.SetBounds(16, 14, 398, 80);
            form.Controls.Add(message);

            var attach = new Button();
            attach.Text = "Attach";
            attach.DialogResult = DialogResult.Yes;
            attach.SetBounds(16, 120, 90, 30);

            var restart = new Button();
            restart.Text = "Restart";
            restart.DialogResult = DialogResult.No;
            restart.SetBounds(114, 120, 90, 30);

            var stop = new Button();
            stop.Text = "Stop";
            stop.DialogResult = DialogResult.Abort;
            stop.SetBounds(212, 120, 90, 30);

            var cancel = new Button();
            cancel.Text = "Cancel";
            cancel.DialogResult = DialogResult.Cancel;
            cancel.SetBounds(310, 120, 90, 30);

            form.Controls.Add(attach);
            form.Controls.Add(restart);
            form.Controls.Add(stop);
            form.Controls.Add(cancel);
            form.AcceptButton = attach;
            form.CancelButton = cancel;

            return form.ShowDialog();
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
