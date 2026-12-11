const practiceMaps = {
  basic: {
    name: 'Basic Practice',
    width: 2000, height: 1250, start: [310, 300], stripe: 365, duration: 2800,
    features: 'Smooth curves / waves / hairpin / square turns / zigzags',
    path: `M 260 300 H 510 C 630 300 630 385 750 385 S 870 300 990 300 H 1510
      C 1735 300 1840 355 1840 530 Q 1840 625 1745 625 H 1350
      A 95 95 0 0 0 1350 815 H 1710 V 1020 H 1320
      L 1215 900 L 1110 1020 L 1005 900 L 900 1020 H 480 V 835 H 260
      Q 130 835 130 705 V 430 Q 130 300 260 300 Z`
  },
  advanced: {
    name: 'Advanced Practice',
    width: 2400, height: 1500, start: [315, 310], stripe: 370, duration: 1650,
    features: 'Broken tape / split box / tight zigzags / junctions',
    path: `M 285 310 H 520 C 610 310 635 425 730 425 S 850 310 940 310 H 1045
      M 1095 310 H 1300 M 1300 135 H 1650 V 485 H 1300 Z
      M 1650 310 H 2000 Q 2200 310 2200 510 V 565
      L 2040 700 L 2200 835 L 2040 970 L 2165 1100
      Q 2165 1245 2010 1245 H 1490 M 1435 1245 H 1270 V 1000 H 1000 V 1245 H 390
      Q 160 1245 160 1015 V 435 Q 160 310 285 310
      M 1270 1000 H 1570 Q 1700 1000 1700 870 V 765 H 620 V 1245
      M 160 765 H 355 Q 465 765 465 875 V 1000 H 1000`
  },
  oval: {
    name: 'PID practice · Basic oval',
    width: 1400, height: 850, start: [495, 210], duration: 4000,
    path: 'M 420 210 H 980 A 220 220 0 0 1 980 650 H 420 A 220 220 0 0 1 420 210 Z'
  },
  bends: {
    name: 'PID practice · S-bends',
    width: 1400, height: 850, start: [255, 430], duration: 2050,
    path: 'M 90 430 H 310 C 465 430 515 310 665 310 S 865 480 1025 480 S 1230 360 1350 360'
  }
};

function drawPracticeTrack(ink, practice) {
  ink.fillStyle = '#fff';
  ink.fillRect(0, 0, practice.width, practice.height);
  ink.strokeStyle = '#111';
  ink.lineWidth = 30;
  ink.lineCap = 'round';
  ink.lineJoin = 'round';
  ink.stroke(new Path2D(practice.path));
}

function drawPracticeMap(practice, logo) {
  const card = document.createElement('canvas');
  card.width = practice.width;
  card.height = practice.height;
  const ink = card.getContext('2d');
  drawPracticeTrack(ink, practice);
  const right = practice.width - 44;
  ink.textAlign = 'right';
  ink.fillStyle = '#15252d';
  ink.font = 'bold 47px sans-serif';
  ink.fillText(practice.name, right, 72);
  ink.font = '21px sans-serif';
  ink.fillText(practice.width + ' × ' + practice.height + ' mm  /  30 mm tape', right, 105);
  ink.drawImage(logo, right - 90, practice.height - 153, 90, 126);
  if (practice.features) {
    ink.textAlign = 'left';
    ink.font = '25px sans-serif';
    ink.fillText(practice.features, 48, 72);
  }
  if (practice.stripe) {
    const y = practice.start[1];
    ink.fillStyle = '#467972';
    ink.fillRect(practice.stripe - 2, y - 53, 4, 34);
    ink.fillRect(practice.stripe - 2, y + 19, 4, 34);
    ink.font = 'bold 21px sans-serif';
    ink.textAlign = 'center';
    ink.fillText('START →', practice.stripe, y - 65);
  }
  return card;
}
