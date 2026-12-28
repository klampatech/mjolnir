// Generated from art/terrain/maps/serenity.json. Do not edit by hand.
// source: original

const data = {
  "header": "Original map layout parameters drawn for the art lane; the terrain is generated from this seed and parameters, not copied from any external data.",
  "source": "original",
  "id": "serenity",
  "name": "Serenity",
  "mapIndex": 2,
  "width": 1280,
  "height": 720,
  "seed": 155921,
  "params": {
    "width": 1280,
    "height": 720,
    "baseY": 500,
    "amplitude": 110,
    "frequency": 2,
    "roughness": 30,
    "points": 33
  },
  "terrainProfile": "[[0,556],[40,552],[80,499],[120,483],[160,490],[200,495],[240,437],[280,414],[320,436],[360,426],[400,444],[440,483],[480,521],[520,555],[560,550],[600,538],[640,523],[680,503],[720,481],[760,456],[800,472],[840,435],[880,436],[920,440],[960,421],[1000,475],[1040,473],[1080,504],[1120,506],[1160,504],[1200,552],[1240,584],[1280,546]]",
  "terrainPath": "M0 720 L0 556 L40 552 L80 499 L120 483 L160 490 L200 495 L240 437 L280 414 L320 436 L360 426 L400 444 L440 483 L480 521 L520 555 L560 550 L600 538 L640 523 L680 503 L720 481 L760 456 L800 472 L840 435 L880 436 L920 440 L960 421 L1000 475 L1040 473 L1080 504 L1120 506 L1160 504 L1200 552 L1240 584 L1280 546 L1280 720 Z",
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
        "y": 430
      },
      {
        "side": "left",
        "slotIndex": 1,
        "x_min": 103,
        "x_max": 143,
        "y": 480
      },
      {
        "side": "left",
        "slotIndex": 2,
        "x_min": 180,
        "x_max": 216,
        "y": 446
      },
      {
        "side": "left",
        "slotIndex": 3,
        "x_min": 250,
        "x_max": 298,
        "y": 477
      },
      {
        "side": "left",
        "slotIndex": 4,
        "x_min": 341,
        "x_max": 385,
        "y": 486
      },
      {
        "side": "left",
        "slotIndex": 5,
        "x_min": 414,
        "x_max": 460,
        "y": 480
      },
      {
        "side": "left",
        "slotIndex": 6,
        "x_min": 492,
        "x_max": 532,
        "y": 470
      },
      {
        "side": "left",
        "slotIndex": 7,
        "x_min": 583,
        "x_max": 621,
        "y": 429
      },
      {
        "side": "right",
        "slotIndex": 0,
        "x_min": 670,
        "x_max": 706,
        "y": 425
      },
      {
        "side": "right",
        "slotIndex": 1,
        "x_min": 739,
        "x_max": 779,
        "y": 458
      },
      {
        "side": "right",
        "slotIndex": 2,
        "x_min": 828,
        "x_max": 868,
        "y": 442
      },
      {
        "side": "right",
        "slotIndex": 3,
        "x_min": 896,
        "x_max": 932,
        "y": 471
      },
      {
        "side": "right",
        "slotIndex": 4,
        "x_min": 978,
        "x_max": 1018,
        "y": 463
      },
      {
        "side": "right",
        "slotIndex": 5,
        "x_min": 1051,
        "x_max": 1103,
        "y": 435
      },
      {
        "side": "right",
        "slotIndex": 6,
        "x_min": 1140,
        "x_max": 1192,
        "y": 470
      },
      {
        "side": "right",
        "slotIndex": 7,
        "x_min": 1222,
        "x_max": 1272,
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
