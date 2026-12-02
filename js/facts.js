/* Figures on the page that do NOT come from the satellite data.
   Each one is shown with its source in the "Data and method" section.
   TEAM: check every value against its source before submitting, then set verified: true. */

export const FACTS = {
  palisades: {
    destroyed: 6837,
    deaths: 12,
    source: "CAL FIRE incident page, Palisades Fire",
    url: "https://www.fire.ca.gov/incidents/2025/1/7/palisades-fire",
    verified: false,
  },
  eaton: {
    destroyed: 9414,
    deaths: 19,
    source: "CAL FIRE incident page, Eaton Fire; deaths per Los Angeles County Medical Examiner",
    url: "https://www.fire.ca.gov/incidents/2025/1/7/eaton-fire",
    verified: false,
  },
  gusts: {
    text: "80 to 100 mph",
    source: "National Weather Service Los Angeles, peak wind gust reports, January 7 to 8, 2025",
    url: "https://www.weather.gov/lox/",
    verified: false,
  },
  dry: {
    text: "Downtown Los Angeles recorded 0.16 inches of rain between May 2024 and the first week of January 2025.",
    source: "National Weather Service Los Angeles climate records",
    url: "https://www.weather.gov/lox/",
    verified: false,
  },
  reactor: {
    text: "One gigawatt is the approximate electrical output of one large nuclear reactor.",
    source: "US Department of Energy, “How much power does a nuclear reactor produce?”",
    url: "https://www.energy.gov/ne/articles/infographic-how-much-power-does-nuclear-reactor-produce",
    verified: false,
  },
};
