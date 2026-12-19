const pintadeWeights = [
  { day: 0, weightG: 30 },
  { day: 7, weightG: 80 },
  { day: 14, weightG: 170 },
  { day: 21, weightG: 300 },
  { day: 28, weightG: 450 },
  { day: 35, weightG: 620 },
  { day: 42, weightG: 780 },
  { day: 49, weightG: 920 },
  { day: 56, weightG: 1040 },
  { day: 63, weightG: 1150 },
  { day: 70, weightG: 1240 },
  { day: 77, weightG: 1300 },
  { day: 84, weightG: 1360 },
  { day: 90, weightG: 1400 },
];

type PoultryValueProfile =
  "sicaPintade" | "sicaPoulet" | "directPoulet" | "pintade";

export const POULTRY_VALUE_PROFILES: Record<
  PoultryValueProfile,
  { priceKg: number; weights: Array<{ day: number; weightG: number }> }
> = {
  sicaPoulet: {
    priceKg: 3.5,
    weights: [
      { day: 0, weightG: 40 },
      { day: 7, weightG: 160 },
      { day: 14, weightG: 380 },
      { day: 21, weightG: 700 },
      { day: 28, weightG: 1000 },
      { day: 35, weightG: 1300 },
      { day: 42, weightG: 1550 },
      { day: 49, weightG: 1750 },
      { day: 56, weightG: 1900 },
      { day: 63, weightG: 2000 },
      { day: 70, weightG: 2100 },
    ],
  },
  directPoulet: {
    priceKg: 8.5,
    weights: [
      { day: 0, weightG: 40 },
      { day: 7, weightG: 160 },
      { day: 14, weightG: 380 },
      { day: 21, weightG: 700 },
      { day: 28, weightG: 1000 },
      { day: 35, weightG: 1300 },
      { day: 42, weightG: 1550 },
      { day: 49, weightG: 1750 },
      { day: 56, weightG: 1900 },
      { day: 63, weightG: 2000 },
      { day: 70, weightG: 2000 },
    ],
  },
  sicaPintade: { priceKg: 6.87, weights: pintadeWeights },
  pintade: {
    priceKg: 11,
    weights: pintadeWeights,
  },
};

export const getPoultryValueProfile = (
  category: "feed" | "direct" | "sica",
  species?: "poulet" | "pintade",
): PoultryValueProfile => {
  if (category === "sica" && species === "pintade") return "sicaPintade";
  if (category === "direct" && species === "pintade") return "pintade";
  if (category === "direct") return "directPoulet";
  return "sicaPoulet";
};

export const estimateWeightKg = (
  profile: PoultryValueProfile,
  ageDays: number,
) => {
  const references = POULTRY_VALUE_PROFILES[profile].weights;
  const first = references[0];
  const last = references[references.length - 1];
  if (ageDays <= first.day) return first.weightG / 1000;
  if (ageDays >= last.day) return last.weightG / 1000;

  for (let index = 1; index < references.length; index += 1) {
    const previous = references[index - 1];
    const next = references[index];
    if (ageDays <= next.day) {
      const ratio = (ageDays - previous.day) / (next.day - previous.day);
      return (
        (previous.weightG + (next.weightG - previous.weightG) * ratio) / 1000
      );
    }
  }

  return last.weightG / 1000;
};

export const profileLabel = (profile: PoultryValueProfile) => {
  if (profile === "directPoulet") return "Poulet vente directe";
  if (profile === "pintade") return "Pintade vente directe";
  if (profile === "sicaPintade") return "Pintade SICA";
  return "Poulet SICA";
};
