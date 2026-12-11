// CSS imports, bundled by esbuild into dist/kodi-remote.css.

/** CSS Modules: class names as written in the file → the unique names esbuild generates. */
declare module "*.module.css" {
  const classes: Record<string, string>;
  export default classes;
}

/** Global stylesheets, imported only for their effect. */
declare module "*.css";
