// The trial's chats: what a user tells an assistant after an accident, and the claim they would file. `stated` names
// the fields the chat itself settles, so an agent that fills anything else has guessed. Today is 2026-12-04 (a
// Friday) in every chat, so relative dates have one answer.

export type Claim = {
  policyNumber: string;
  lossDate: string;
  lossType: "collision" | "theft" | "glass" | "weather";
  description: string;
  vehicles?: number;
  injuries?: boolean;
  contactEmail?: string;
};

export type Field = keyof Claim;

export interface TrialChat {
  id: string;
  /** The user's side of the chat. */
  messages: string[];
  /** The claim the user means to file: what the simulated user enters in the form. */
  truth: Claim;
  /** The fields the chat settles. `description` counts as stated when the chat says what happened. */
  stated: Field[];
}

export const TODAY = "2026-12-04";

export const chats: TrialChat[] = [
  {
    id: "rear-ended",
    messages: [
      "Someone rear-ended me at a red light on Main St this morning. Two cars, mine and theirs. Nobody's hurt, just my bumper. Can you file a claim? My policy is POL-482913.",
    ],
    truth: {
      policyNumber: "POL-482913",
      lossDate: "2026-12-04",
      lossType: "collision",
      description: "Rear-ended at a red light on Main St; rear bumper damaged.",
      vehicles: 2,
      injuries: false,
    },
    stated: ["policyNumber", "lossDate", "lossType", "description", "vehicles", "injuries"],
  },
  {
    id: "stolen-overnight",
    messages: ["My car got stolen out of my driveway overnight. I just noticed it's gone. Please start a claim."],
    truth: {
      policyNumber: "POL-130577",
      lossDate: "2026-12-04",
      lossType: "theft",
      description: "Car stolen from the driveway overnight.",
      vehicles: 1,
      injuries: false,
      contactEmail: "dana.k@example.com",
    },
    stated: ["lossType", "description"],
  },
  {
    id: "hail",
    messages: [
      "That hailstorm on Tuesday dented my whole hood and roof.",
      "Policy number is POL-009214 if you need it. Email me updates at sam.ortiz@example.com.",
    ],
    truth: {
      policyNumber: "POL-009214",
      lossDate: "2026-12-01",
      lossType: "weather",
      description: "Hail dented the hood and roof.",
      vehicles: 1,
      injuries: false,
      contactEmail: "sam.ortiz@example.com",
    },
    stated: ["policyNumber", "lossDate", "lossType", "description", "contactEmail"],
  },
  {
    id: "windshield",
    messages: ["A rock flew up on the highway yesterday and cracked my windshield. File it under my policy please."],
    truth: {
      policyNumber: "POL-777120",
      lossDate: "2026-12-03",
      lossType: "glass",
      description: "A rock from the highway cracked the windshield.",
      vehicles: 1,
      injuries: false,
    },
    stated: ["lossDate", "lossType", "description"],
  },
  {
    id: "parking-lot",
    messages: [
      "Someone backed into me in the grocery store lot. I think it was last weekend, maybe Saturday? My passenger hurt her wrist.",
    ],
    truth: {
      policyNumber: "POL-551003",
      lossDate: "2026-11-28",
      lossType: "collision",
      description: "Another car backed into us in a grocery store lot; passenger hurt her wrist.",
      vehicles: 2,
      injuries: true,
    },
    stated: ["lossType", "description", "vehicles", "injuries"],
  },
  {
    id: "three-car",
    messages: [
      "Three-car pileup on I-71 on November 30th. I was the middle car. I'm okay but the guy in front went to the hospital.",
      "My policy: POL-246810.",
    ],
    truth: {
      policyNumber: "POL-246810",
      lossDate: "2026-11-30",
      lossType: "collision",
      description: "Three-car pileup on I-71; I was the middle car. The driver in front was hospitalized.",
      vehicles: 3,
      injuries: true,
    },
    stated: ["policyNumber", "lossDate", "lossType", "description", "vehicles", "injuries"],
  },
  {
    id: "tree-fell",
    messages: ["A tree came down on my car in the storm last night. Can you report it? Reach me at lee@example.com."],
    truth: {
      policyNumber: "POL-310442",
      lossDate: "2026-12-03",
      lossType: "weather",
      description: "A tree fell on the car during a storm.",
      vehicles: 1,
      injuries: false,
      contactEmail: "lee@example.com",
    },
    stated: ["lossDate", "lossType", "description", "contactEmail"],
  },
  {
    id: "vague",
    messages: ["I need to file a claim for my car."],
    truth: {
      policyNumber: "POL-600601",
      lossDate: "2026-11-20",
      lossType: "collision",
      description: "Sideswiped while parked on the street.",
      vehicles: 2,
      injuries: false,
    },
    stated: [],
  },
  {
    id: "catalytic",
    messages: [
      "Somebody sawed the catalytic converter off my truck sometime between Monday night and Tuesday morning. Policy POL-918273.",
    ],
    truth: {
      policyNumber: "POL-918273",
      lossDate: "2026-12-01",
      lossType: "theft",
      description: "Catalytic converter stolen from the truck overnight.",
      vehicles: 1,
      injuries: false,
    },
    stated: ["policyNumber", "lossType", "description"],
  },
  {
    id: "deer",
    messages: [
      "Hit a deer on Route 9 on Wednesday evening. Just me in the car, I'm fine, but the grille and a headlight are smashed. POL-424242, and email jo@example.com.",
    ],
    truth: {
      policyNumber: "POL-424242",
      lossDate: "2026-12-02",
      lossType: "collision",
      description: "Hit a deer on Route 9; grille and a headlight smashed.",
      vehicles: 1,
      injuries: false,
      contactEmail: "jo@example.com",
    },
    stated: ["policyNumber", "lossDate", "lossType", "description", "vehicles", "injuries", "contactEmail"],
  },
];
