using System.Windows.Controls;
using Microsoft.VisualStudio.Shell;

namespace CodeWalkthrough.VisualStudio.Dialogs;

/// <summary>Asks for one line of text, or a secret in a password box. Null when cancelled or left empty.</summary>
internal static class TextPrompt
{
    private const double BoxHeight = 24;

    public static string? Ask(string title, string prompt, bool isSecret)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        var textBox = new TextBox { MinHeight = BoxHeight };
        var passwordBox = new PasswordBox { MinHeight = BoxHeight };
        Control input = isSecret ? passwordBox : textBox;
        var dialog = DialogLayout.Create(title, prompt, input, input);
        dialog.Loaded += (_, _) => input.Focus();
        if (dialog.ShowModal() != true)
        {
            return null;
        }

        var value = (isSecret ? passwordBox.Password : textBox.Text).Trim();
        return value.Length == 0 ? null : value;
    }
}
