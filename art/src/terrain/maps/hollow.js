// Generated from art/terrain/maps/hollow.json. Do not edit by hand.
// source: original

const data = {
  "header": "Original map layout parameters drawn for the art lane; the terrain is generated from this seed and parameters, not copied from any external data.",
  "source": "original",
  "id": "hollow",
  "name": "Hollow",
  "mapIndex": 0,
  "width": 1280,
  "height": 720,
  "seed": 104729,
  "params": {
    "width": 1280,
    "height": 720,
    "baseY": 560,
    "amplitude": 80,
    "frequency": 2,
    "roughness": 18,
    "points": 33
  },
  "terrainProfile": "[[0,610],[40,595],[80,607],[120,591],[160,596],[200,568],[240,550],[280,518],[320,528],[360,516],[400,519],[440,543],[480,564],[520,580],[560,592],[600,597],[640,600],[680,614],[720,618],[760,606],[800,590],[840,552],[880,536],[920,527],[960,505],[1000,514],[1040,533],[1080,527],[1120,541],[1160,561],[1200,566],[1240,579],[1280,578]]",
  "terrainPath": "M0 720 L0 610 L40 595 L80 607 L120 591 L160 596 L200 568 L240 550 L280 518 L320 528 L360 516 L400 519 L440 543 L480 564 L520 580 L560 592 L600 597 L640 600 L680 614 L720 618 L760 606 L800 590 L840 552 L880 536 L920 527 L960 505 L1000 514 L1040 533 L1080 527 L1120 541 L1160 561 L1200 566 L1240 579 L1280 578 L1280 720 Z",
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
        "x_min": 15,
        "x_max": 61,
        "y": 438
      },
      {
        "side": "left",
        "slotIndex": 1,
        "x_min": 97,
        "x_max": 137,
        "y": 446
      },
      {
        "side": "left",
        "slotIndex": 2,
        "x_min": 178,
        "x_max": 230,
        "y": 434
      },
      {
        "side": "left",
        "slotIndex": 3,
        "x_min": 249,
        "x_max": 301,
        "y": 434
      },
      {
        "side": "left",
        "slotIndex": 4,
        "x_min": 345,
        "x_max": 391,
        "y": 432
      },
      {
        "side": "left",
        "slotIndex": 5,
        "x_min": 418,
        "x_max": 466,
        "y": 447
      },
      {
        "side": "left",
        "slotIndex": 6,
        "x_min": 498,
        "x_max": 548,
        "y": 411
      },
      {
        "side": "left",
        "slotIndex": 7,
        "x_min": 578,
        "x_max": 626,
        "y": 425
      },
      {
        "side": "right",
        "slotIndex": 0,
        "x_min": 653,
        "x_max": 699,
        "y": 444
      },
      {
        "side": "right",
        "slotIndex": 1,
        "x_min": 733,
        "x_max": 781,
        "y": 456
      },
      {
        "side": "right",
        "slotIndex": 2,
        "x_min": 817,
        "x_max": 859,
        "y": 446
      },
      {
        "side": "right",
        "slotIndex": 3,
        "x_min": 898,
        "x_max": 936,
        "y": 408
      },
      {
        "side": "right",
        "slotIndex": 4,
        "x_min": 969,
        "x_max": 1019,
        "y": 477
      },
      {
        "side": "right",
        "slotIndex": 5,
        "x_min": 1064,
        "x_max": 1106,
        "y": 423
      },
      {
        "side": "right",
        "slotIndex": 6,
        "x_min": 1135,
        "x_max": 1183,
        "y": 411
      },
      {
        "side": "right",
        "slotIndex": 7,
        "x_min": 1218,
        "x_max": 1256,
        "y": 407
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
