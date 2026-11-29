// Modules the build makes (scripts/build.ts).
declare module 'virtual:worker' {
  /** The render worker, bundled as one classic script. */
  const source: string;
  export default source;
}
