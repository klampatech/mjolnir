// Generated from art/terrain/maps/warmtower.json. Do not edit by hand.
// source: original

const data = {
  "header": "Original map layout parameters drawn for the art lane; the terrain is generated from this seed and parameters, not copied from any external data.",
  "source": "original",
  "id": "warmtower",
  "name": "Warmtower",
  "mapIndex": 7,
  "width": 1280,
  "height": 720,
  "seed": 282407,
  "params": {
    "width": 1280,
    "height": 720,
    "baseY": 540,
    "amplitude": 70,
    "frequency": 3,
    "roughness": 24,
    "points": 33
  },
  "terrainProfile": "[[0,551],[40,511],[80,497],[120,511],[160,527],[200,543],[240,557],[280,590],[320,604],[360,571],[400,543],[440,538],[480,518],[520,500],[560,511],[600,505],[640,539],[680,544],[720,542],[760,557],[800,546],[840,539],[880,513],[920,492],[960,512],[1000,518],[1040,525],[1080,559],[1120,559],[1160,555],[1200,591],[1240,574],[1280,573]]",
  "terrainPath": "M0 720 L0 551 L40 511 L80 497 L120 511 L160 527 L200 543 L240 557 L280 590 L320 604 L360 571 L400 543 L440 538 L480 518 L520 500 L560 511 L600 505 L640 539 L680 544 L720 542 L760 557 L800 546 L840 539 L880 513 L920 492 L960 512 L1000 518 L1040 525 L1080 559 L1120 559 L1160 555 L1200 591 L1240 574 L1280 573 L1280 720 Z",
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
        "x_min": 27,
        "x_max": 63,
        "y": 415
      },
      {
        "side": "left",
        "slotIndex": 1,
        "x_min": 102,
        "x_max": 148,
        "y": 472
      },
      {
        "side": "left",
        "slotIndex": 2,
        "x_min": 174,
        "x_max": 222,
        "y": 460
      },
      {
        "side": "left",
        "slotIndex": 3,
        "x_min": 249,
        "x_max": 299,
        "y": 430
      },
      {
        "side": "left",
        "slotIndex": 4,
        "x_min": 338,
        "x_max": 382,
        "y": 476
      },
      {
        "side": "left",
        "slotIndex": 5,
        "x_min": 426,
        "x_max": 462,
        "y": 418
      },
      {
        "side": "left",
        "slotIndex": 6,
        "x_min": 506,
        "x_max": 544,
        "y": 484
      },
      {
        "side": "left",
        "slotIndex": 7,
        "x_min": 578,
        "x_max": 620,
        "y": 415
      },
      {
        "side": "right",
        "slotIndex": 0,
        "x_min": 662,
        "x_max": 700,
        "y": 439
      },
      {
        "side": "right",
        "slotIndex": 1,
        "x_min": 739,
        "x_max": 779,
        "y": 466
      },
      {
        "side": "right",
        "slotIndex": 2,
        "x_min": 819,
        "x_max": 859,
        "y": 408
      },
      {
        "side": "right",
        "slotIndex": 3,
        "x_min": 888,
        "x_max": 938,
        "y": 484
      },
      {
        "side": "right",
        "slotIndex": 4,
        "x_min": 974,
        "x_max": 1014,
        "y": 434
      },
      {
        "side": "right",
        "slotIndex": 5,
        "x_min": 1060,
        "x_max": 1100,
        "y": 428
      },
      {
        "side": "right",
        "slotIndex": 6,
        "x_min": 1145,
        "x_max": 1189,
        "y": 442
      },
      {
        "side": "right",
        "slotIndex": 7,
        "x_min": 1225,
        "x_max": 1271,
        "y": 458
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
