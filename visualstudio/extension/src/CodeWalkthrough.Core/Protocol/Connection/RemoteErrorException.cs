using System;

namespace CodeWalkthrough.Core.Protocol;

/// <summary>The other side answered a request with <c>error</c>, or the connection closed before it answered.</summary>
public sealed class RemoteErrorException : Exception {
  public RemoteErrorException(string message)
      : base(message) {
  }
}
