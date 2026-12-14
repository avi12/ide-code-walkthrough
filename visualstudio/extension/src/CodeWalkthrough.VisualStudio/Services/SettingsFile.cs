using System.IO;
using System.Threading.Tasks;
using CodeWalkthrough.Core.Storage;
using Microsoft.VisualStudio.Shell;

namespace CodeWalkthrough.VisualStudio.Services;

/// <summary>Open Settings: the host's settings file in the editor, created as an empty object first.</summary>
internal sealed class SettingsFile
{
    private const string EmptySettings = "{}";

    private readonly AsyncPackage package;

    public SettingsFile(AsyncPackage package)
    {
        this.package = package;
    }

    public async Task OpenAsync()
    {
        var path = StorageLocations.SettingsFile;
        if (!File.Exists(path))
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            File.WriteAllText(path, EmptySettings);
        }

        await package.JoinableTaskFactory.SwitchToMainThreadAsync(package.DisposalToken);
        VsShellUtilities.OpenDocument(package, path);
    }
}
