// Types an app sees. In a file of their own, so that its type check does not come across MapLibre, which is not installed there
/** Where the base map comes from. Any address with the layers of OpenMapTiles will do */
export interface Tiles {
  /** A TileJSON file */
  vector: string
  /** Heights for the shading of hills, in the terrarium form, with {z} {x} {y}. false: no shading */
  height: string | false
}
export interface Credit {
  name: string
  url: string
}
