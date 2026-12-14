using System;

namespace CodeWalkthrough.Core.Protocol;

/// <summary>Thrown by a handler for a method it does not know; a request is answered with an error.</summary>
public sealed class UnknownMethodException : Exception {
  public UnknownMethodException(string method)
      : base($"Unknown method: {method}") {
    Method = method;
  }

  public string Method {
    get;
  }
}
