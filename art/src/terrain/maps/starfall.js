// Generated from art/terrain/maps/starfall.json. Do not edit by hand.
// source: original

const data = {
  "header": "Original map layout parameters drawn for the art lane; the terrain is generated from this seed and parameters, not copied from any external data.",
  "source": "original",
  "id": "starfall",
  "name": "Starfall",
  "mapIndex": 9,
  "width": 1280,
  "height": 720,
  "seed": 333113,
  "params": {
    "width": 1280,
    "height": 720,
    "baseY": 510,
    "amplitude": 120,
    "frequency": 4,
    "roughness": 34,
    "points": 33
  },
  "terrainProfile": "[[0,533],[40,491],[80,437],[120,455],[160,495],[200,574],[240,549],[280,518],[320,513],[360,435],[400,468],[440,512],[480,559],[520,562],[560,554],[600,569],[640,538],[680,486],[720,458],[760,488],[800,524],[840,594],[880,594],[920,529],[960,524],[1000,482],[1040,444],[1080,476],[1120,491],[1160,558],[1200,564],[1240,519],[1280,510]]",
  "terrainPath": "M0 720 L0 533 L40 491 L80 437 L120 455 L160 495 L200 574 L240 549 L280 518 L320 513 L360 435 L400 468 L440 512 L480 559 L520 562 L560 554 L600 569 L640 538 L680 486 L720 458 L760 488 L800 524 L840 594 L880 594 L920 529 L960 524 L1000 482 L1040 444 L1080 476 L1120 491 L1160 558 L1200 564 L1240 519 L1280 510 L1280 720 Z",
  "spawn": {
    "slotsPerSide": 8,
    "modes": [
      "ordered",
      "reversed",
      "mirrored",
      "random"
    ],
    "smallMode": {
      "variant": "compact",
      "belowPlayers": 4
    },
    "slots": [
      {
        "side": "left",
        "slotIndex": 0,
        "x_min": 19,
        "x_max": 59,
        "y": 411
      },
      {
        "side": "left",
        "slotIndex": 1,
        "x_min": 93,
        "x_max": 137,
        "y": 417
      },
      {
        "side": "left",
        "slotIndex": 2,
        "x_min": 178,
        "x_max": 220,
        "y": 439
      },
      {
        "side": "left",
        "slotIndex": 3,
        "x_min": 251,
        "x_max": 297,
        "y": 468
      },
      {
        "side": "left",
        "slotIndex": 4,
        "x_min": 338,
        "x_max": 386,
        "y": 438
      },
      {
        "side": "left",
        "slotIndex": 5,
        "x_min": 415,
        "x_max": 461,
        "y": 419
      },
      {
        "side": "left",
        "slotIndex": 6,
        "x_min": 495,
        "x_max": 537,
        "y": 438
      },
      {
        "side": "left",
        "slotIndex": 7,
        "x_min": 583,
        "x_max": 619,
        "y": 412
      },
      {
        "side": "right",
        "slotIndex": 0,
        "x_min": 653,
        "x_max": 699,
        "y": 422
      },
      {
        "side": "right",
        "slotIndex": 1,
        "x_min": 740,
        "x_max": 788,
        "y": 463
      },
      {
        "side": "right",
        "slotIndex": 2,
        "x_min": 815,
        "x_max": 863,
        "y": 468
      },
      {
        "side": "right",
        "slotIndex": 3,
        "x_min": 900,
        "x_max": 950,
        "y": 446
      },
      {
        "side": "right",
        "slotIndex": 4,
        "x_min": 975,
        "x_max": 1027,
        "y": 462
      },
      {
        "side": "right",
        "slotIndex": 5,
        "x_min": 1060,
        "x_max": 1098,
        "y": 422
      },
      {
        "side": "right",
        "slotIndex": 6,
        "x_min": 1135,
        "x_max": 1175,
        "y": 430
      },
      {
        "side": "right",
        "slotIndex": 7,
        "x_min": 1211,
        "x_max": 1257,
        "y": 443
      }
    ]
  }
};

function deepFreeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

export const map = deepFreeze(data);
export default map;
