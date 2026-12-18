// the shape of the live map data that the server sends and the browser draws

// one splash bar, one direction only
export type Bar = {
  // area doing the painting
  from: string
  // area getting painted
  to: string
  // how full the bar is, 0 to 100
  percent: number
}

// what the server says the map looks like right now
export type MapState = {
  // which team owns each block, keyed by area id
  owners: Record<string, string>
  // every bar that has some paint in it
  bars: Bar[]
}
