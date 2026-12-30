using System.IO;

namespace CodeWalkthrough.Core.Storage;

/// <summary>
/// Where things sit inside the installed extension folder. The csproj places them there through its
/// <c>PagesFolderName</c>, <c>HostFolderName</c> and <c>HostExecutableName</c> properties, which must match these.
/// </summary>
public static class InstallLayout {
  private const string PAGES_FOLDER_NAME = "pages";
  private const string HOST_FOLDER_NAME = "host";
  private const string HOST_EXECUTABLE_NAME = "CodeWalkthroughHost.exe";
  private const string X64_LOADER_FOLDER = @"runtimes\win-x64\native";
  private const string ARM64_LOADER_FOLDER = @"runtimes\win-arm64\native";

  public static string PagesFolder(string installFolder) => Path.Combine(installFolder, PAGES_FOLDER_NAME);

  public static string HostExecutable(string installFolder) =>
      Path.Combine(installFolder, HOST_FOLDER_NAME, HOST_EXECUTABLE_NAME);

  /// <summary>The WebView2 NuGet package's folder for the native loader of the running architecture (Visual Studio is x64 or arm64).</summary>
  public static string WebViewLoaderFolder(string installFolder, bool isArm64) =>
      Path.Combine(installFolder, isArm64 ? ARM64_LOADER_FOLDER : X64_LOADER_FOLDER);
}
