// Generated from art/terrain/maps/deeproot.json. Do not edit by hand.
// source: original

const data = {
  "header": "Original map layout parameters drawn for the art lane; the terrain is generated from this seed and parameters, not copied from any external data.",
  "source": "original",
  "id": "deeproot",
  "name": "Deeproot",
  "mapIndex": 5,
  "width": 1280,
  "height": 720,
  "seed": 231701,
  "params": {
    "width": 1280,
    "height": 720,
    "baseY": 460,
    "amplitude": 95,
    "frequency": 3,
    "roughness": 28,
    "points": 33
  },
  "terrainProfile": "[[0,499],[40,465],[80,450],[120,441],[160,412],[200,444],[240,471],[280,482],[320,497],[360,500],[400,522],[440,511],[480,455],[520,415],[560,411],[600,423],[640,413],[680,442],[720,469],[760,470],[800,504],[840,483],[880,487],[920,474],[960,430],[1000,392],[1040,420],[1080,429],[1120,431],[1160,495],[1200,520],[1240,533],[1280,495]]",
  "terrainPath": "M0 720 L0 499 L40 465 L80 450 L120 441 L160 412 L200 444 L240 471 L280 482 L320 497 L360 500 L400 522 L440 511 L480 455 L520 415 L560 411 L600 423 L640 413 L680 442 L720 469 L760 470 L800 504 L840 483 L880 487 L920 474 L960 430 L1000 392 L1040 420 L1080 429 L1120 431 L1160 495 L1200 520 L1240 533 L1280 495 L1280 720 Z",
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
        "x_min": 24,
        "x_max": 64,
        "y": 463
      },
      {
        "side": "left",
        "slotIndex": 1,
        "x_min": 99,
        "x_max": 151,
        "y": 425
      },
      {
        "side": "left",
        "slotIndex": 2,
        "x_min": 180,
        "x_max": 218,
        "y": 417
      },
      {
        "side": "left",
        "slotIndex": 3,
        "x_min": 256,
        "x_max": 300,
        "y": 454
      },
      {
        "side": "left",
        "slotIndex": 4,
        "x_min": 343,
        "x_max": 385,
        "y": 456
      },
      {
        "side": "left",
        "slotIndex": 5,
        "x_min": 425,
        "x_max": 471,
        "y": 443
      },
      {
        "side": "left",
        "slotIndex": 6,
        "x_min": 502,
        "x_max": 550,
        "y": 482
      },
      {
        "side": "left",
        "slotIndex": 7,
        "x_min": 583,
        "x_max": 631,
        "y": 427
      },
      {
        "side": "right",
        "slotIndex": 0,
        "x_min": 661,
        "x_max": 703,
        "y": 411
      },
      {
        "side": "right",
        "slotIndex": 1,
        "x_min": 745,
        "x_max": 791,
        "y": 472
      },
      {
        "side": "right",
        "slotIndex": 2,
        "x_min": 810,
        "x_max": 854,
        "y": 470
      },
      {
        "side": "right",
        "slotIndex": 3,
        "x_min": 900,
        "x_max": 942,
        "y": 481
      },
      {
        "side": "right",
        "slotIndex": 4,
        "x_min": 972,
        "x_max": 1014,
        "y": 437
      },
      {
        "side": "right",
        "slotIndex": 5,
        "x_min": 1060,
        "x_max": 1112,
        "y": 407
      },
      {
        "side": "right",
        "slotIndex": 6,
        "x_min": 1135,
        "x_max": 1177,
        "y": 450
      },
      {
        "side": "right",
        "slotIndex": 7,
        "x_min": 1213,
        "x_max": 1263,
        "y": 439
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
