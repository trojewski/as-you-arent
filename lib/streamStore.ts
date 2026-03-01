let storedStream: MediaStream | null = null;

export function setStream(stream: MediaStream) {
  storedStream = stream;
}

export function getStream() {
  return storedStream;
}

