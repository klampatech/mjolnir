// Generated from art/terrain/maps/ironshaft.json. Do not edit by hand.
// source: original

const data = {
  "header": "Original map layout parameters drawn for the art lane; the terrain is generated from this seed and parameters, not copied from any external data.",
  "source": "original",
  "id": "ironshaft",
  "name": "Ironshaft",
  "mapIndex": 10,
  "width": 1280,
  "height": 720,
  "seed": 358471,
  "params": {
    "width": 1280,
    "height": 720,
    "baseY": 550,
    "amplitude": 65,
    "frequency": 2,
    "roughness": 16,
    "points": 33
  },
  "terrainProfile": "[[0,535],[40,530],[80,527],[120,528],[160,513],[200,524],[240,539],[280,553],[320,566],[360,584],[400,599],[440,605],[480,596],[520,585],[560,574],[600,541],[640,534],[680,532],[720,537],[760,531],[800,515],[840,528],[880,546],[920,541],[960,573],[1000,564],[1040,591],[1080,590],[1120,572],[1160,566],[1200,561],[1240,560],[1280,528]]",
  "terrainPath": "M0 720 L0 535 L40 530 L80 527 L120 528 L160 513 L200 524 L240 539 L280 553 L320 566 L360 584 L400 599 L440 605 L480 596 L520 585 L560 574 L600 541 L640 534 L680 532 L720 537 L760 531 L800 515 L840 528 L880 546 L920 541 L960 573 L1000 564 L1040 591 L1080 590 L1120 572 L1160 566 L1200 561 L1240 560 L1280 528 L1280 720 Z",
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
        "x_min": 25,
        "x_max": 65,
        "y": 422
      },
      {
        "side": "left",
        "slotIndex": 1,
        "x_min": 96,
        "x_max": 144,
        "y": 419
      },
      {
        "side": "left",
        "slotIndex": 2,
        "x_min": 178,
        "x_max": 230,
        "y": 429
      },
      {
        "side": "left",
        "slotIndex": 3,
        "x_min": 259,
        "x_max": 307,
        "y": 485
      },
      {
        "side": "left",
        "slotIndex": 4,
        "x_min": 338,
        "x_max": 382,
        "y": 486
      },
      {
        "side": "left",
        "slotIndex": 5,
        "x_min": 418,
        "x_max": 468,
        "y": 434
      },
      {
        "side": "left",
        "slotIndex": 6,
        "x_min": 508,
        "x_max": 548,
        "y": 474
      },
      {
        "side": "left",
        "slotIndex": 7,
        "x_min": 580,
        "x_max": 630,
        "y": 464
      },
      {
        "side": "right",
        "slotIndex": 0,
        "x_min": 664,
        "x_max": 700,
        "y": 451
      },
      {
        "side": "right",
        "slotIndex": 1,
        "x_min": 734,
        "x_max": 776,
        "y": 456
      },
      {
        "side": "right",
        "slotIndex": 2,
        "x_min": 814,
        "x_max": 864,
        "y": 406
      },
      {
        "side": "right",
        "slotIndex": 3,
        "x_min": 898,
        "x_max": 948,
        "y": 464
      },
      {
        "side": "right",
        "slotIndex": 4,
        "x_min": 971,
        "x_max": 1019,
        "y": 442
      },
      {
        "side": "right",
        "slotIndex": 5,
        "x_min": 1055,
        "x_max": 1091,
        "y": 439
      },
      {
        "side": "right",
        "slotIndex": 6,
        "x_min": 1143,
        "x_max": 1187,
        "y": 473
      },
      {
        "side": "right",
        "slotIndex": 7,
        "x_min": 1224,
        "x_max": 1270,
        "y": 422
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
