// Generated from art/terrain/maps/harbour-town.json. Do not edit by hand.
// source: original

const data = {
  "header": "Original map layout parameters drawn for the art lane; the terrain is generated from this seed and parameters, not copied from any external data.",
  "source": "original",
  "id": "harbour-town",
  "name": "Harbour Town",
  "mapIndex": 1,
  "width": 1280,
  "height": 720,
  "seed": 130363,
  "params": {
    "width": 1280,
    "height": 720,
    "baseY": 520,
    "amplitude": 60,
    "frequency": 3,
    "roughness": 22,
    "points": 33
  },
  "terrainProfile": "[[0,543],[40,525],[80,512],[120,526],[160,488],[200,498],[240,505],[280,527],[320,551],[360,558],[400,568],[440,558],[480,548],[520,539],[560,500],[600,494],[640,472],[680,467],[720,487],[760,531],[800,535],[840,527],[880,536],[920,523],[960,534],[1000,503],[1040,473],[1080,477],[1120,471],[1160,480],[1200,513],[1240,526],[1280,543]]",
  "terrainPath": "M0 720 L0 543 L40 525 L80 512 L120 526 L160 488 L200 498 L240 505 L280 527 L320 551 L360 558 L400 568 L440 558 L480 548 L520 539 L560 500 L600 494 L640 472 L680 467 L720 487 L760 531 L800 535 L840 527 L880 536 L920 523 L960 534 L1000 503 L1040 473 L1080 477 L1120 471 L1160 480 L1200 513 L1240 526 L1280 543 L1280 720 Z",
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
        "x_max": 70,
        "y": 477
      },
      {
        "side": "left",
        "slotIndex": 1,
        "x_min": 88,
        "x_max": 138,
        "y": 438
      },
      {
        "side": "left",
        "slotIndex": 2,
        "x_min": 184,
        "x_max": 224,
        "y": 412
      },
      {
        "side": "left",
        "slotIndex": 3,
        "x_min": 263,
        "x_max": 303,
        "y": 434
      },
      {
        "side": "left",
        "slotIndex": 4,
        "x_min": 338,
        "x_max": 384,
        "y": 479
      },
      {
        "side": "left",
        "slotIndex": 5,
        "x_min": 407,
        "x_max": 457,
        "y": 464
      },
      {
        "side": "left",
        "slotIndex": 6,
        "x_min": 497,
        "x_max": 533,
        "y": 428
      },
      {
        "side": "left",
        "slotIndex": 7,
        "x_min": 581,
        "x_max": 629,
        "y": 460
      },
      {
        "side": "right",
        "slotIndex": 0,
        "x_min": 663,
        "x_max": 699,
        "y": 420
      },
      {
        "side": "right",
        "slotIndex": 1,
        "x_min": 738,
        "x_max": 784,
        "y": 476
      },
      {
        "side": "right",
        "slotIndex": 2,
        "x_min": 819,
        "x_max": 861,
        "y": 450
      },
      {
        "side": "right",
        "slotIndex": 3,
        "x_min": 902,
        "x_max": 940,
        "y": 414
      },
      {
        "side": "right",
        "slotIndex": 4,
        "x_min": 969,
        "x_max": 1017,
        "y": 410
      },
      {
        "side": "right",
        "slotIndex": 5,
        "x_min": 1060,
        "x_max": 1098,
        "y": 446
      },
      {
        "side": "right",
        "slotIndex": 6,
        "x_min": 1130,
        "x_max": 1180,
        "y": 441
      },
      {
        "side": "right",
        "slotIndex": 7,
        "x_min": 1222,
        "x_max": 1262,
        "y": 469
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
