// Modules the build makes (scripts/build.ts).
declare module 'virtual:worker' {
  /** The render worker, bundled as one classic script. */
  const source: string;
  export default source;
}
declare module 'virtual:build' {
  const build: import('../scripts/version.ts').Stamp;
  export default build;
}
declare module 'virtual:guide-data' {
  const data: import('../scripts/guide-data.ts').GuideData;
  export default data;
}
