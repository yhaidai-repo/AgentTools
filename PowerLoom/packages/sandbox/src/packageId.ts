// NuGet's rule for a package id; nothing it allows can start an option, leave a command's argument or break out of XML.
export const PACKAGE_ID = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}$/;
