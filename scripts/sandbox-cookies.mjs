// Ports do not isolate cookies. Prevent this tool from overwriting sessions
// held by other AidaPass instances using the same loopback host.
export function sandboxCookies(port, name) {
  const prefix = name + "_" + port + "_";
  return (req, res, next) => {
    req.headers.cookie = (req.headers.cookie || "")
      .split(/;\s*/)
      .filter((value) => value.startsWith(prefix))
      .map((value) => value.slice(prefix.length))
      .join("; ");
    const setCookie = res.cookie.bind(res);
    res.cookie = (name, value, options) =>
      setCookie(prefix + name, value, options);
    next();
  };
}
