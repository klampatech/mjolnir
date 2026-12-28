// Generated from art/terrain/maps/skyline.json. Do not edit by hand.
// source: original

const data = {
  "header": "Original map layout parameters drawn for the art lane; the terrain is generated from this seed and parameters, not copied from any external data.",
  "source": "original",
  "id": "skyline",
  "name": "Skyline",
  "mapIndex": 3,
  "width": 1280,
  "height": 720,
  "seed": 181081,
  "params": {
    "width": 1280,
    "height": 720,
    "baseY": 580,
    "amplitude": 45,
    "frequency": 4,
    "roughness": 12,
    "points": 33
  },
  "terrainProfile": "[[0,608],[40,586],[80,571],[120,571],[160,554],[200,558],[240,574],[280,596],[320,586],[360,576],[400,563],[440,554],[480,554],[520,580],[560,588],[600,602],[640,606],[680,591],[720,578],[760,552],[800,561],[840,585],[880,586],[920,597],[960,594],[1000,594],[1040,582],[1080,558],[1120,564],[1160,566],[1200,599],[1240,615],[1280,602]]",
  "terrainPath": "M0 720 L0 608 L40 586 L80 571 L120 571 L160 554 L200 558 L240 574 L280 596 L320 586 L360 576 L400 563 L440 554 L480 554 L520 580 L560 588 L600 602 L640 606 L680 591 L720 578 L760 552 L800 561 L840 585 L880 586 L920 597 L960 594 L1000 594 L1040 582 L1080 558 L1120 564 L1160 566 L1200 599 L1240 615 L1280 602 L1280 720 Z",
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
        "x_max": 67,
        "y": 459
      },
      {
        "side": "left",
        "slotIndex": 1,
        "x_min": 99,
        "x_max": 141,
        "y": 436
      },
      {
        "side": "left",
        "slotIndex": 2,
        "x_min": 178,
        "x_max": 228,
        "y": 485
      },
      {
        "side": "left",
        "slotIndex": 3,
        "x_min": 265,
        "x_max": 309,
        "y": 459
      },
      {
        "side": "left",
        "slotIndex": 4,
        "x_min": 327,
        "x_max": 379,
        "y": 418
      },
      {
        "side": "left",
        "slotIndex": 5,
        "x_min": 412,
        "x_max": 458,
        "y": 455
      },
      {
        "side": "left",
        "slotIndex": 6,
        "x_min": 497,
        "x_max": 539,
        "y": 443
      },
      {
        "side": "left",
        "slotIndex": 7,
        "x_min": 574,
        "x_max": 618,
        "y": 477
      },
      {
        "side": "right",
        "slotIndex": 0,
        "x_min": 664,
        "x_max": 710,
        "y": 414
      },
      {
        "side": "right",
        "slotIndex": 1,
        "x_min": 736,
        "x_max": 786,
        "y": 465
      },
      {
        "side": "right",
        "slotIndex": 2,
        "x_min": 823,
        "x_max": 859,
        "y": 416
      },
      {
        "side": "right",
        "slotIndex": 3,
        "x_min": 893,
        "x_max": 931,
        "y": 415
      },
      {
        "side": "right",
        "slotIndex": 4,
        "x_min": 986,
        "x_max": 1028,
        "y": 425
      },
      {
        "side": "right",
        "slotIndex": 5,
        "x_min": 1051,
        "x_max": 1099,
        "y": 440
      },
      {
        "side": "right",
        "slotIndex": 6,
        "x_min": 1134,
        "x_max": 1176,
        "y": 478
      },
      {
        "side": "right",
        "slotIndex": 7,
        "x_min": 1212,
        "x_max": 1260,
        "y": 434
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
