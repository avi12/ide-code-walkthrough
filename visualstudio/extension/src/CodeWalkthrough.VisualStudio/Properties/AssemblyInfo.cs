using CodeWalkthrough.VisualStudio.Infrastructure;
using Microsoft.VisualStudio.Shell;
using System.Reflection;
using System.Runtime.InteropServices;

[assembly: AssemblyTitle("CodeWalkthrough.VisualStudio")]
[assembly: AssemblyProduct("Code Walkthrough")]
[assembly: ComVisible(false)]
[assembly: ProvideCodeBase(AssemblyName = BundledAssemblies.WebViewCore, Version = BundledAssemblies.WebViewVersion, PublicKeyToken = BundledAssemblies.WebViewPublicKeyToken, CodeBase = BundledAssemblies.WebViewCoreCodeBase)]
[assembly: ProvideCodeBase(AssemblyName = BundledAssemblies.WebViewWpf, Version = BundledAssemblies.WebViewVersion, PublicKeyToken = BundledAssemblies.WebViewPublicKeyToken, CodeBase = BundledAssemblies.WebViewWpfCodeBase)]
