using System.Linq;
using System.Xml.Linq;

namespace CodeWalkthrough.Core.Storage;

/// <summary>The extension's version is the one in its <c>extension.vsixmanifest</c>; nothing else spells it.</summary>
public static class ManifestVersion {
  public const string MANIFEST_FILE_NAME = "extension.vsixmanifest";
  public const string UNKNOWN = "0.0.0";
  private const string IDENTITY_ELEMENT = "Identity";
  private const string VERSION_ATTRIBUTE = "Version";

  public static string Read(string manifestXml) {
    var identity = XDocument.Parse(manifestXml).Descendants().FirstOrDefault(element => element.Name.LocalName == IDENTITY_ELEMENT);
    return identity?.Attribute(VERSION_ATTRIBUTE)?.Value ?? UNKNOWN;
  }
}
