// Generated from art/terrain/maps/heros-shore.json. Do not edit by hand.
// source: original

const data = {
  "header": "Original map layout parameters drawn for the art lane; the terrain is generated from this seed and parameters, not copied from any external data.",
  "source": "original",
  "id": "heros-shore",
  "name": "Hero's Shore",
  "mapIndex": 4,
  "width": 1280,
  "height": 720,
  "seed": 206369,
  "params": {
    "width": 1280,
    "height": 720,
    "baseY": 600,
    "amplitude": 35,
    "frequency": 1,
    "roughness": 14,
    "points": 33
  },
  "terrainProfile": "[[0,615],[40,624],[80,612],[120,603],[160,601],[200,595],[240,603],[280,592],[320,577],[360,583],[400,592],[440,581],[480,583],[520,595],[560,585],[600,577],[640,586],[680,586],[720,587],[760,580],[800,588],[840,595],[880,603],[920,611],[960,602],[1000,622],[1040,628],[1080,611],[1120,617],[1160,629],[1200,626],[1240,627],[1280,606]]",
  "terrainPath": "M0 720 L0 615 L40 624 L80 612 L120 603 L160 601 L200 595 L240 603 L280 592 L320 577 L360 583 L400 592 L440 581 L480 583 L520 595 L560 585 L600 577 L640 586 L680 586 L720 587 L760 580 L800 588 L840 595 L880 603 L920 611 L960 602 L1000 622 L1040 628 L1080 611 L1120 617 L1160 629 L1200 626 L1240 627 L1280 606 L1280 720 Z",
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
        "x_max": 53,
        "y": 456
      },
      {
        "side": "left",
        "slotIndex": 1,
        "x_min": 96,
        "x_max": 144,
        "y": 482
      },
      {
        "side": "left",
        "slotIndex": 2,
        "x_min": 185,
        "x_max": 225,
        "y": 453
      },
      {
        "side": "left",
        "slotIndex": 3,
        "x_min": 254,
        "x_max": 296,
        "y": 431
      },
      {
        "side": "left",
        "slotIndex": 4,
        "x_min": 330,
        "x_max": 380,
        "y": 449
      },
      {
        "side": "left",
        "slotIndex": 5,
        "x_min": 418,
        "x_max": 454,
        "y": 464
      },
      {
        "side": "left",
        "slotIndex": 6,
        "x_min": 495,
        "x_max": 541,
        "y": 446
      },
      {
        "side": "left",
        "slotIndex": 7,
        "x_min": 585,
        "x_max": 627,
        "y": 460
      },
      {
        "side": "right",
        "slotIndex": 0,
        "x_min": 661,
        "x_max": 697,
        "y": 418
      },
      {
        "side": "right",
        "slotIndex": 1,
        "x_min": 742,
        "x_max": 784,
        "y": 444
      },
      {
        "side": "right",
        "slotIndex": 2,
        "x_min": 814,
        "x_max": 856,
        "y": 418
      },
      {
        "side": "right",
        "slotIndex": 3,
        "x_min": 901,
        "x_max": 945,
        "y": 416
      },
      {
        "side": "right",
        "slotIndex": 4,
        "x_min": 984,
        "x_max": 1022,
        "y": 420
      },
      {
        "side": "right",
        "slotIndex": 5,
        "x_min": 1054,
        "x_max": 1102,
        "y": 435
      },
      {
        "side": "right",
        "slotIndex": 6,
        "x_min": 1144,
        "x_max": 1190,
        "y": 477
      },
      {
        "side": "right",
        "slotIndex": 7,
        "x_min": 1224,
        "x_max": 1272,
        "y": 432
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
