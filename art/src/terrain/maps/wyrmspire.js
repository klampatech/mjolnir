// Generated from art/terrain/maps/wyrmspire.json. Do not edit by hand.
// source: original

const data = {
  "header": "Original map layout parameters drawn for the art lane; the terrain is generated from this seed and parameters, not copied from any external data.",
  "source": "original",
  "id": "wyrmspire",
  "name": "Wyrmspire",
  "mapIndex": 6,
  "width": 1280,
  "height": 720,
  "seed": 257053,
  "params": {
    "width": 1280,
    "height": 720,
    "baseY": 480,
    "amplitude": 150,
    "frequency": 5,
    "roughness": 20,
    "points": 33
  },
  "terrainProfile": "[[0,524],[40,438],[80,390],[120,431],[160,518],[200,569],[240,565],[280,473],[320,423],[360,403],[400,483],[440,539],[480,572],[520,520],[560,425],[600,385],[640,420],[680,512],[720,558],[760,537],[800,464],[840,396],[880,400],[920,462],[960,534],[1000,554],[1040,480],[1080,401],[1120,382],[1160,424],[1200,521],[1240,554],[1280,533]]",
  "terrainPath": "M0 720 L0 524 L40 438 L80 390 L120 431 L160 518 L200 569 L240 565 L280 473 L320 423 L360 403 L400 483 L440 539 L480 572 L520 520 L560 425 L600 385 L640 420 L680 512 L720 558 L760 537 L800 464 L840 396 L880 400 L920 462 L960 534 L1000 554 L1040 480 L1080 401 L1120 382 L1160 424 L1200 521 L1240 554 L1280 533 L1280 720 Z",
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
        "x_min": 11,
        "x_max": 57,
        "y": 458
      },
      {
        "side": "left",
        "slotIndex": 1,
        "x_min": 94,
        "x_max": 136,
        "y": 473
      },
      {
        "side": "left",
        "slotIndex": 2,
        "x_min": 182,
        "x_max": 220,
        "y": 477
      },
      {
        "side": "left",
        "slotIndex": 3,
        "x_min": 261,
        "x_max": 307,
        "y": 437
      },
      {
        "side": "left",
        "slotIndex": 4,
        "x_min": 331,
        "x_max": 373,
        "y": 466
      },
      {
        "side": "left",
        "slotIndex": 5,
        "x_min": 420,
        "x_max": 456,
        "y": 438
      },
      {
        "side": "left",
        "slotIndex": 6,
        "x_min": 496,
        "x_max": 546,
        "y": 427
      },
      {
        "side": "left",
        "slotIndex": 7,
        "x_min": 574,
        "x_max": 626,
        "y": 411
      },
      {
        "side": "right",
        "slotIndex": 0,
        "x_min": 662,
        "x_max": 700,
        "y": 465
      },
      {
        "side": "right",
        "slotIndex": 1,
        "x_min": 738,
        "x_max": 782,
        "y": 473
      },
      {
        "side": "right",
        "slotIndex": 2,
        "x_min": 814,
        "x_max": 864,
        "y": 412
      },
      {
        "side": "right",
        "slotIndex": 3,
        "x_min": 895,
        "x_max": 935,
        "y": 418
      },
      {
        "side": "right",
        "slotIndex": 4,
        "x_min": 980,
        "x_max": 1022,
        "y": 468
      },
      {
        "side": "right",
        "slotIndex": 5,
        "x_min": 1062,
        "x_max": 1098,
        "y": 419
      },
      {
        "side": "right",
        "slotIndex": 6,
        "x_min": 1133,
        "x_max": 1183,
        "y": 427
      },
      {
        "side": "right",
        "slotIndex": 7,
        "x_min": 1215,
        "x_max": 1265,
        "y": 409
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
