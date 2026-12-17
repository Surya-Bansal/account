/**
 * Built-in knowledge of common Canadian merchants, used when there is no history to learn from.
 * Keys and aliases are compared after squashing to uppercase A–Z/0–9 (see `lookupDirectory`).
 * Only chains are listed — local restaurants and shops are learned from your own history.
 */
export interface DirectoryEntry {
  key: string
  display: string
  category: string
  aliases: string[]
}

const D = (key: string, display: string, category: string, aliases: string[] = []): DirectoryEntry => ({ key, display, category, aliases })

export const MERCHANT_DIRECTORY: DirectoryEntry[] = [
  // Groceries
  D('COSTCO', 'Costco', 'Groceries', ['COSTCOWHOLESALE', 'COSTCOBUSINESSCENTRE', 'COSTCOCANADA']),
  D('WALMART', 'Walmart', 'Groceries', ['WALMARTSUPERCENTRE', 'WALMARTCANADA', 'WALMARTONLINE', 'WM']),
  D('NOFRILLS', 'No Frills', 'Groceries', ['NOFRILLSCANADA', 'YOURNOFRILLS']),
  D('FOODBASICS', 'Food Basics', 'Groceries'),
  D('FRESHCO', 'FreshCo', 'Groceries'),
  D('METRO', 'Metro', 'Groceries', ['METROONTARIO', 'METROQUEBEC', 'SUPERC']),
  D('SOBEYS', 'Sobeys', 'Groceries', ['FOODLAND', 'IGA', 'THRIFTYFOODS']),
  D('SAFEWAY', 'Safeway', 'Groceries'),
  D('LOB LAWS', 'Loblaws', 'Groceries', ['LOBLAWS', 'VALUMART', 'INDEPENDENTGROCER', 'YOURINDEPENDENTGROCER']),
  D('REALCANADIANSUPERSTORE', 'Real Canadian Superstore', 'Groceries', ['RCSS', 'SUPERSTORE']),
  D('WHOLEFOODS', 'Whole Foods', 'Groceries', ['WHOLEFOODSMARKET']),
  D('TANDT', 'T&T Supermarket', 'Groceries', ['TANDTSUPERMARKET', 'TNTSUPERSTORE']),
  D('FARMBOY', 'Farm Boy', 'Groceries'),
  D('BULKBARN', 'Bulk Barn', 'Groceries'),
  // Household & home
  D('DOLLARAMA', 'Dollarama', 'Household supplies'),
  D('DOLLARTREE', 'Dollar Tree', 'Household supplies'),
  D('GIANTTIGER', 'Giant Tiger', 'Household supplies'),
  D('LONDONDRUGS', 'London Drugs', 'Household supplies'),
  D('IKEA', 'IKEA', 'Furniture', ['IKEACANADA']),
  D('HOMESENSE', 'Homesense', 'Furniture', ['HOMESENSECANADA']),
  D('WINNERS', 'Winners', 'Clothing'),
  D('MARSHALLS', 'Marshalls', 'Clothing'),
  D('CANADIAN TIRE', 'Canadian Tire', 'General', ['CANADIANTIRE', 'CTC', 'CTFS', 'CANADIANTIREFINANCIAL']),
  D('HOMEDEPOT', 'Home Depot', 'Home improvement', ['HOMEDEPOTCANADA', 'HDEPOT']),
  D('LOWES', "Lowe's", 'Home improvement', ['LOWESCANADA', 'RONA', 'RENODEPOT']),
  D('AMAZON', 'Amazon', 'General', ['AMZN', 'AMAZONCA', 'AMAZONMARKETPLACE', 'AMAZONPRIME']),
  D('TEMU', 'Temu', 'General', ['TEMUCANADA']),
  D('ALIEXPRESS', 'AliExpress', 'General'),
  D('EBAY', 'eBay', 'General'),
  D('COSTCOGAS', 'Costco Gas', 'Gas/fuel', ['COSTCOGASBAR', 'COSTCOFUEL']),
  // Dining out
  D('TIMHORTONS', 'Tim Hortons', 'Dining out', ['TIMHORTONSCANADA']),
  D('STARBUCKS', 'Starbucks', 'Dining out', ['STARBUCKSCOFFEE', 'SBUX']),
  D('MCDONALDS', "McDonald's", 'Dining out', ['MCD', 'MCDONALD', 'MCDONALDSRESTAURANT']),
  D('UBEREATS', 'Uber Eats', 'Dining out', ['UBEREATSCANADA']),
  D('SKIPTHEDISHES', 'Skip the Dishes', 'Dining out'),
  D('AW', 'A&W', 'Dining out', ['AANDW', 'AWRESTAURANT', 'AWCANADA']),
  D('SWISSCHALET', 'Swiss Chalet', 'Dining out'),
  D('KFC', 'KFC', 'Dining out', ['KENTUCKYFRIEDCHICKEN']),
  D('PIZZAPIZZA', 'Pizza Pizza', 'Dining out'),
  D('DOMINOS', "Domino's", 'Dining out', ['DOMINOSPIZZA']),
  D('PIZZAHUT', 'Pizza Hut', 'Dining out'),
  D('HARVEYS', "Harvey's", 'Dining out'),
  D('WENDYS', "Wendy's", 'Dining out'),
  D('BURGERKING', 'Burger King', 'Dining out'),
  D('MARYBROWNS', "Mary Brown's", 'Dining out', ['MARYBROWN', 'MARYBROWNSCHICKEN']),
  D('TACOBELL', 'Taco Bell', 'Dining out'),
  D('LITTLECAESARS', "Little Caesar's", 'Dining out', ['LITTLECAESARSPIZZA']),
  D('BOSTONPIZZA', 'Boston Pizza', 'Dining out'),
  D('SECOND CUP', 'Second Cup', 'Dining out'),
  D('COFFEE TIME', 'Coffee Time', 'Dining out'),
  D('SUBWAYRESTAURANT', 'Subway', 'Dining out', ['SUBWAY']),
  D('DOORDASH', 'DoorDash', 'Dining out', ['DOORDASHCANADA']),
  // Fuel
  D('ESSO', 'Esso', 'Gas/fuel', ['ESSOIMPERIALOIL', 'IMPERIALOIL', 'ESSOCANADA']),
  D('PETROCANADA', 'Petro-Canada', 'Gas/fuel', ['PETRO']),
  D('SHELL', 'Shell', 'Gas/fuel', ['SHELLCANADA', 'SHELLFUEL']),
  D('CHEVRON', 'Chevron', 'Gas/fuel'),
  D('IRVING', 'Irving', 'Gas/fuel', ['IRVINGOIL']),
  D('ULTRAMAR', 'Ultramar', 'Gas/fuel'),
  D('HUSKY', 'Husky', 'Gas/fuel'),
  D('PIONEER', 'Pioneer', 'Gas/fuel'),
  D('7ELEVEN', '7-Eleven', 'General'),
  // Utilities
  D('ENBRIDGE', 'Enbridge Gas', 'Heat/gas', ['ENBRIDGEGAS', 'ENBRIDGEGASDISTRIBUTION', 'UNIONGAS']),
  D('HYDROONE', 'Hydro One', 'Utilities'),
  D('TORONTOHYDRO', 'Toronto Hydro', 'Utilities'),
  D('ALECTRA', 'Alectra Utilities', 'Utilities'),
  D('HYDROQUEBEC', 'Hydro Québec', 'Utilities'),
  D('BCHYDRO', 'BC Hydro', 'Utilities'),
  D('FORTISBC', 'FortisBC', 'Heat/gas'),
  D('ENMAX', 'ENMAX', 'Utilities'),
  D('DIRECTENERGY', 'Direct Energy', 'Heat/gas'),
  D('ENERCARE', 'Enercare', 'Heat/gas'),
  D('CITY OF', 'City of', 'Utilities', ['CITYOFTORONTO', 'CITYOFMISSISSAUGA', 'CITYOFBRAMPTON', 'CITYOFVAUGHAN']),
  // Telecom
  D('BELL', 'Bell', 'TV/Phone/Internet', ['BELLCANADA', 'BELLMOBILE', 'BELLTV', 'BELLALIANT', 'BILLSBELLCA']),
  D('ROGERS', 'Rogers', 'TV/Phone/Internet', ['ROGERSWIRELESS', 'ROGERSABLE', 'ROGERSBANK', 'FIDO', 'CHATR']),
  D('TELUS', 'Telus', 'TV/Phone/Internet', ['TELUSMOBILITY', 'TELUSCOMMUNICATIONS', 'KOODO', 'PUBLICMOBILE']),
  D('VIRGINPLUS', 'Virgin Plus', 'TV/Phone/Internet', ['VIRGINMOBILE']),
  D('FREEDOMMOBILE', 'Freedom Mobile', 'TV/Phone/Internet'),
  D('SHAW', 'Shaw', 'TV/Phone/Internet', ['SHAWCABLE', 'SHAWMOBILE', 'SHAWDIRECT']),
  D('VIDEOTRON', 'Videotron', 'TV/Phone/Internet', ['VIDEOTRONLTEE', 'HELIX']),
  D('XPLORNET', 'Xplornet', 'TV/Phone/Internet'),
  D('STARLINK', 'Starlink', 'TV/Phone/Internet'),
  // Getting around
  D('UBER', 'Uber', 'Taxi', ['UBERTRIP', 'UBERCANADA', 'UBER*TRIP', 'UBER HELP']),
  D('LYFT', 'Lyft', 'Taxi'),
  D('GOTRANSIT', 'GO Transit', 'Bus/train', ['GOTRANSIT']),
  D('VIARAIL', 'VIA Rail', 'Bus/train', ['VIA']),
  D('AIRCANADA', 'Air Canada', 'Plane', ['AIRCANADA', 'ACA']),
  D('WESTJET', 'WestJet', 'Plane'),
  D('FLAIR', 'Flair Airlines', 'Plane'),
  D('PORTER', 'Porter Airlines', 'Plane'),
  D('AIRTRANSAT', 'Air Transat', 'Plane'),
  D('AIRBNB', 'Airbnb', 'Lodging'),
  D('BOOKING', 'Booking.com', 'Lodging', ['BOOKINGCOM']),
  D('EXPEDIA', 'Expedia', 'Lodging'),
  D('MARRIOTT', 'Marriott', 'Lodging'),
  D('HILTON', 'Hilton', 'Lodging'),
  D('CHOICEHOTELS', 'Choice Hotels', 'Lodging', ['COMFORTINN', 'QUALITYINN']),
  D('PARKING', 'Parking', 'Parking', ['IMPERIALPARKING', 'GREENP', 'INDIGO']),
  // Entertainment
  D('CINEPLEX', 'Cineplex', 'Movies', ['CINEPLEXCOM', 'CINEPLEXENTERTAINMENT']),
  D('LANDMARKCINEMAS', 'Landmark Cinemas', 'Movies'),
  D('SPOTIFY', 'Spotify', 'Music'),
  D('APPLECOM', 'Apple', 'Entertainment - Other', ['APPLECOMBILL', 'APPLE', 'ITUNESCOM']),
  D('NETFLIX', 'Netflix', 'Streaming'),
  D('DISNEYPLUS', 'Disney+', 'Streaming'),
  D('PRIMEVIDEO', 'Prime Video', 'Streaming', ['AMAZONPRIMEVIDEO']),
  D('YOUTUBE', 'YouTube', 'Streaming', ['GOOGLE YOUTUBE', 'YOUTUBEPREMIUM', 'YT']),
  D('CRUNCHYROLL', 'Crunchyroll', 'Streaming'),
  D('STEAM', 'Steam', 'Entertainment - Other', ['STEAMPURCHASE', 'STEAMGAMES']),
  D('PLAYSTATION', 'PlayStation', 'Entertainment - Other', ['SONYPLAYSTATION', 'PSN']),
  D('XBOX', 'Xbox', 'Entertainment - Other', ['MICROSOXXBOX']),
  D('TICKETMASTER', 'Ticketmaster', 'Entertainment - Other'),
  D('EVENTBRITE', 'Eventbrite', 'Entertainment - Other'),
  D('NINTENDO', 'Nintendo', 'Entertainment - Other'),
  // Health & life
  D('SHOPPERSDRUGMART', 'Shoppers Drug Mart', 'Pharmacy', ['SHOPPERS', 'SDM', 'PHARMAPRIX', 'BEAUTYBOUTIQUE']),
  D('JEANCOUTU', 'Jean Coutu', 'Pharmacy'),
  D('LIFELABS', 'LifeLabs', 'Health - Other'),
  D('GOODLIFE', 'GoodLife Fitness', 'Fitness', ['GOODLIFEFITNESS']),
  D('PLANETFITNESS', 'Planet Fitness', 'Fitness'),
  // Fees that are not really expenses
  D('INTERAC', 'Interac', 'General', ['INTERACETRANSFER', 'INTERACONLINE']),
]

const DIRECTORY_BY_KEY: ReadonlyMap<string, DirectoryEntry> = (() => {
  const map = new Map<string, DirectoryEntry>()
  for (const entry of MERCHANT_DIRECTORY) {
    for (const k of [entry.key, ...entry.aliases]) {
      const squashed = k.toUpperCase().replace(/[^A-Z0-9]/g, '')
      // The first entry for a key wins, so a specific brand is never shadowed by a generic alias.
      if (squashed && !map.has(squashed)) map.set(squashed, entry)
    }
  }
  return map
})()

export function lookupDirectory(key: string): DirectoryEntry | null {
  if (!key) return null
  return DIRECTORY_BY_KEY.get(key.toUpperCase().replace(/[^A-Z0-9]/g, '')) ?? null
}
