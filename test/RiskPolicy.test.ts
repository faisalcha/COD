import { RiskPolicy, RiskContext } from "@/domain/risk/RiskPolicy";

const base: RiskContext = {
  priorDelivered: 0, priorRto: 0, priorFraud: 0,
  codAmountPaisa: 200000n, isCod: true, orgAvgCodPaisa: 250000n,
  phoneValid: true, phoneIsLandline: false,
  addressLength: 40, addressHasAreaMarker: true, cityPresent: true,
  emailPresent: false, emailLooksReal: false,
  ordersFromPhoneLastHour: 1, ordersToAddressLast24h: 1,
};

// 1) Trusted repeat customer -> LOW
const trusted = RiskPolicy.score({ ...base, priorDelivered: 6, priorRto: 0 });
console.assert(trusted.band === "LOW", "trusted should be LOW", trusted);

// 2) First-time, slightly thin address -> typically LOW/low-MEDIUM
const firstTimer = RiskPolicy.score({ ...base, addressHasAreaMarker: false });
console.assert(["LOW", "MEDIUM"].includes(firstTimer.band), "first-timer band", firstTimer);

// 3) Bad phone + short address + high value -> MEDIUM/HIGH
const sketchy = RiskPolicy.score({
  ...base, phoneValid: false, addressLength: 8, addressHasAreaMarker: false,
  cityPresent: false, codAmountPaisa: 1200000n,
});
console.assert(sketchy.band !== "LOW", "sketchy should not be LOW", sketchy);

// 4) Prior fraud + high RTO -> HIGH
const knownBad = RiskPolicy.score({ ...base, priorDelivered: 0, priorRto: 3, priorFraud: 1 });
console.assert(knownBad.band === "HIGH", "known-bad should be HIGH", knownBad);

// 5) Prepaid always LOW regardless of other signals
const prepaid = RiskPolicy.score({ ...base, isCod: false, priorRto: 5, priorFraud: 2 });
console.assert(prepaid.band === "LOW" && prepaid.score === 0, "prepaid short-circuits", prepaid);

console.log("RiskPolicy band checks:",
  { trusted: trusted.score, firstTimer: firstTimer.score, sketchy: sketchy.score, knownBad: knownBad.score, prepaid: prepaid.score });
