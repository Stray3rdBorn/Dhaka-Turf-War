// the ten areas, their shapes and who touches who

// a spot on the map as x and y
export type Point = [number, number]

// everything one area needs
export type Area = {
  // short name used inside the code
  id: string
  // name players see
  name: string
  // team paint colour
  colour: string
  // corners of the block, going around it
  shape: Point[]
}

// bold comic colours, one per area
export const AREAS: Area[] = [
  // the far north
  { id: 'uttara', name: 'Uttara', colour: '#1d6fe8', shape: [[120,20],[250,12],[285,90],[303,108],[267,128],[159,149],[102,106],[110,100]] },
  // north west
  { id: 'mirpur', name: 'Mirpur', colour: '#e63946', shape: [[27,259],[30,240],[45,150],[102,106],[159,149],[144,254],[124,269]] },
  // between Mirpur and Gulshan
  { id: 'banani', name: 'Banani', colour: '#ff4fa3', shape: [[144,254],[159,149],[267,128],[228,272]] },
  // east of Banani
  { id: 'gulshan', name: 'Gulshan', colour: '#8338ec', shape: [[303,108],[337,142],[279,318],[228,272],[267,128]] },
  // far east
  { id: 'badda', name: 'Badda', colour: '#ff7a00', shape: [[337,142],[345,150],[385,250],[350,330],[344,355],[283,327],[279,318]] },
  // west
  { id: 'mohammadpur', name: 'Mohammadpur', colour: '#ffc300', shape: [[39,405],[15,350],[27,259],[124,269],[136,362]] },
  // the middle
  { id: 'farmgate', name: 'Farmgate', colour: '#a5562a', shape: [[188,398],[136,362],[124,269],[144,254],[228,272],[279,318],[283,327]] },
  // south west
  { id: 'dhanmondi', name: 'Dhanmondi', colour: '#2a9d3a', shape: [[68,524],[50,430],[39,405],[136,362],[188,398],[189,448]] },
  // south east
  { id: 'motijheel', name: 'Motijheel', colour: '#00a99d', shape: [[344,355],[330,420],[300,500],[283,523],[189,448],[188,398],[283,327]] },
  // the far south
  { id: 'oldDhaka', name: 'Old Dhaka', colour: '#7cb518', shape: [[283,523],[235,585],[140,600],[70,535],[68,524],[189,448]] },
]

// one shared edge between two neighbours
export type Border = {
  // first neighbour
  a: string
  // second neighbour
  b: string
  // where the shared edge starts and ends
  edge: [Point, Point]
}

// every pair of neighbours on the map
export const BORDERS: Border[] = [
  { a: 'uttara', b: 'mirpur', edge: [[102,106],[159,149]] },
  { a: 'uttara', b: 'banani', edge: [[159,149],[267,128]] },
  { a: 'uttara', b: 'gulshan', edge: [[267,128],[303,108]] },
  { a: 'mirpur', b: 'banani', edge: [[144,254],[159,149]] },
  { a: 'mirpur', b: 'mohammadpur', edge: [[27,259],[124,269]] },
  { a: 'mirpur', b: 'farmgate', edge: [[124,269],[144,254]] },
  { a: 'banani', b: 'gulshan', edge: [[228,272],[267,128]] },
  { a: 'banani', b: 'farmgate', edge: [[144,254],[228,272]] },
  { a: 'gulshan', b: 'badda', edge: [[279,318],[337,142]] },
  { a: 'gulshan', b: 'farmgate', edge: [[228,272],[279,318]] },
  { a: 'badda', b: 'motijheel', edge: [[283,327],[344,355]] },
  { a: 'mohammadpur', b: 'farmgate', edge: [[124,269],[136,362]] },
  { a: 'mohammadpur', b: 'dhanmondi', edge: [[39,405],[136,362]] },
  { a: 'farmgate', b: 'dhanmondi', edge: [[136,362],[188,398]] },
  { a: 'farmgate', b: 'motijheel', edge: [[188,398],[283,327]] },
  { a: 'dhanmondi', b: 'motijheel', edge: [[188,398],[189,448]] },
  { a: 'dhanmondi', b: 'oldDhaka', edge: [[68,524],[189,448]] },
  { a: 'motijheel', b: 'oldDhaka', edge: [[189,448],[283,523]] },
]

// one splash bar, one direction only
export type Bar = {
  // area doing the painting
  from: string
  // area getting painted
  to: string
  // how full it is, 0 to 100
  percent: number
}

// what the server says the map looks like right now
export type MapState = {
  // which team owns each block, keyed by area id
  owners: Record<string, string>
  // every bar that has some paint in it
  bars: Bar[]
}
