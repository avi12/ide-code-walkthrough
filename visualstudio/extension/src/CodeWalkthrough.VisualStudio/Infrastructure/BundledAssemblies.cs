namespace CodeWalkthrough.VisualStudio.Infrastructure;

/// <summary>
/// The WebView2 assemblies the VSIX carries, registered by code base so Visual Studio binds this extension to its own
/// copy whatever version the IDE loads itself. The version matches the Microsoft.Web.WebView2 PackageReference.
/// </summary>
internal static class BundledAssemblies
{
    public const string WebViewVersion = "1.0.3719.77";
    public const string WebViewPublicKeyToken = "2a8ab48044d2601e";
    public const string WebViewCore = "Microsoft.Web.WebView2.Core";
    public const string WebViewWpf = "Microsoft.Web.WebView2.Wpf";
    public const string WebViewCoreCodeBase = PackageFolder + WebViewCore + AssemblyExtension;
    public const string WebViewWpfCodeBase = PackageFolder + WebViewWpf + AssemblyExtension;
    private const string PackageFolder = "$PackageFolder$\\";
    private const string AssemblyExtension = ".dll";
}
