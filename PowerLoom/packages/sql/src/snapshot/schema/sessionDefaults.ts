// A module is created under its own settings and they stay on the session afterwards. Tables, computed columns and
// filtered indexes need these two ON, so the scripts restore them before such objects.
export const SESSION_DEFAULTS = "SET ANSI_NULLS ON\nSET QUOTED_IDENTIFIER ON";
