// Generated from art/terrain/maps/practice-slope.json. Do not edit by hand.
// source: original

const data = {
  "header": "Original map layout parameters drawn for the art lane; the terrain is generated from this seed and parameters, not copied from any external data.",
  "source": "original",
  "id": "practice-slope",
  "name": "Practice Slope",
  "mapIndex": 8,
  "width": 1280,
  "height": 720,
  "seed": 307759,
  "params": {
    "width": 1280,
    "height": 720,
    "baseY": 440,
    "amplitude": 25,
    "frequency": 1,
    "roughness": 6,
    "points": 33
  },
  "terrainProfile": "[[0,438],[40,439],[80,440],[120,436],[160,435],[200,436],[240,437],[280,426],[320,428],[360,433],[400,435],[440,433],[480,437],[520,439],[560,433],[600,431],[640,434],[680,438],[720,438],[760,441],[800,440],[840,451],[880,447],[920,448],[960,451],[1000,449],[1040,449],[1080,451],[1120,452],[1160,448],[1200,445],[1240,447],[1280,440]]",
  "terrainPath": "M0 720 L0 438 L40 439 L80 440 L120 436 L160 435 L200 436 L240 437 L280 426 L320 428 L360 433 L400 435 L440 433 L480 437 L520 439 L560 433 L600 431 L640 434 L680 438 L720 438 L760 441 L800 440 L840 451 L880 447 L920 448 L960 451 L1000 449 L1040 449 L1080 451 L1120 452 L1160 448 L1200 445 L1240 447 L1280 440 L1280 720 Z",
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
        "x_min": 20,
        "x_max": 66,
        "y": 446
      },
      {
        "side": "left",
        "slotIndex": 1,
        "x_min": 106,
        "x_max": 144,
        "y": 451
      },
      {
        "side": "left",
        "slotIndex": 2,
        "x_min": 189,
        "x_max": 225,
        "y": 461
      },
      {
        "side": "left",
        "slotIndex": 3,
        "x_min": 260,
        "x_max": 300,
        "y": 476
      },
      {
        "side": "left",
        "slotIndex": 4,
        "x_min": 334,
        "x_max": 378,
        "y": 474
      },
      {
        "side": "left",
        "slotIndex": 5,
        "x_min": 410,
        "x_max": 456,
        "y": 430
      },
      {
        "side": "left",
        "slotIndex": 6,
        "x_min": 497,
        "x_max": 541,
        "y": 443
      },
      {
        "side": "left",
        "slotIndex": 7,
        "x_min": 577,
        "x_max": 615,
        "y": 442
      },
      {
        "side": "right",
        "slotIndex": 0,
        "x_min": 653,
        "x_max": 693,
        "y": 418
      },
      {
        "side": "right",
        "slotIndex": 1,
        "x_min": 742,
        "x_max": 780,
        "y": 417
      },
      {
        "side": "right",
        "slotIndex": 2,
        "x_min": 819,
        "x_max": 871,
        "y": 473
      },
      {
        "side": "right",
        "slotIndex": 3,
        "x_min": 893,
        "x_max": 935,
        "y": 454
      },
      {
        "side": "right",
        "slotIndex": 4,
        "x_min": 983,
        "x_max": 1027,
        "y": 430
      },
      {
        "side": "right",
        "slotIndex": 5,
        "x_min": 1054,
        "x_max": 1102,
        "y": 436
      },
      {
        "side": "right",
        "slotIndex": 6,
        "x_min": 1133,
        "x_max": 1175,
        "y": 450
      },
      {
        "side": "right",
        "slotIndex": 7,
        "x_min": 1221,
        "x_max": 1269,
        "y": 468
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
