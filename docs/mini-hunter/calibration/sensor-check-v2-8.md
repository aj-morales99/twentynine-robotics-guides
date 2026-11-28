---
layout: default
title: Sensor Check · Mini Hunter V2.8
description: Set the line sensor thresholds and check the distance sensors using the robot’s OLED.
---

# Sensor Check · Mini Hunter V2.8

Set the line sensor thresholds and check the distance sensors using the robot’s OLED.

## Check the white line

1. On a secure stand, [open CAL Mode](sinyas-v2-8.html#open-cal-mode-on-the-robot) and open **Sensor Check** with **SW2**. The first view is **Line Check**.
2. Hold a black floor sample under the left sensor at normal driving height. The left pair should show `..`. Replace it with the white line sample. The left pair should show `##`.

    <figure class="guide-figure guide-figure--compact step-figure">
      <a href="../../assets/images/mini-hunter/calibration/mh-cal-v28-check-line.png"><img src="../../assets/images/mini-hunter/calibration/mh-cal-v28-check-line.png" width="576" height="172" alt="V2.8 Line Check OLED with two hash marks on the left and two dots on the right" loading="lazy"></a>
      <figcaption><strong>Line Check.</strong> The left sensor sees the line (<code>##</code>). The right sensor sees the floor (<code>..</code>).</figcaption>
    </figure>

3. If the pair does not change between black and white, turn the matching potentiometer screw a little while watching the OLED. Recheck both samples after each change.
4. Repeat for the right sensor. Check the two sides separately, then put white under both. Both pairs should show `##`.

<figure class="guide-figure step-figure">
  <a href="../../assets/images/mini-hunter/calibration/mh-cal-line-01-potentiometers.png"><img src="../../assets/images/mini-hunter/calibration/mh-cal-line-01-potentiometers.png" alt="FullVision board with arrows pointing to its two line sensor potentiometers" loading="lazy"></a>
  <figcaption>Use the small screw on the same side as the reading you want to change. Keep the wheels raised while adjusting it.</figcaption>
</figure>

## Check the distance sensors

1. Tap **SW1** to switch to **Enemy Check (cm)**. Place a box about **60 cm**, **50 cm**, then **25 cm** directly in front of each sensor, one sensor at a time. Look for its reading to fall as the box gets closer.

    <p><strong>Three sensors.</strong> Read the numbers as front left, front center, and front right.</p>
    <figure class="guide-figure guide-figure--compact step-figure">
      <a href="../../assets/images/mini-hunter/calibration/mh-cal-v28-check-enemy-3.png"><img src="../../assets/images/mini-hunter/calibration/mh-cal-v28-check-enemy-3.png" width="576" height="172" alt="Three-sensor V2.8 Enemy Check OLED with 80, 42, and 28 centimeters across one row" loading="lazy"></a>
      <figcaption><strong>Three-sensor example.</strong> The front-right reading is 28 cm.</figcaption>
    </figure>

    <p><strong>Five sensors.</strong> The top number row is the same. The two numbers below it are the outer left and outer right sensors.</p>
    <figure class="guide-figure guide-figure--compact step-figure">
      <a href="../../assets/images/mini-hunter/calibration/mh-cal-v28-check-enemy-5.png"><img src="../../assets/images/mini-hunter/calibration/mh-cal-v28-check-enemy-5.png" width="576" height="172" alt="Five-sensor V2.8 Enemy Check OLED with front readings 80, 42, and 28 on the first row and outer readings 43 and 80 below" loading="lazy"></a>
      <figcaption><strong>Five-sensor example.</strong> The outer-left reading is 43 cm. Your readings will change with the target.</figcaption>
    </figure>

2. Hold **SW2** for two seconds to return to the CAL menu.

<nav class="calibration-route-nav calibration-lesson-nav" aria-label="Lesson navigation">
  <a href="sinyas-v2-8.html">All V2.8 lessons</a>
  <a href="motor-check-v2-8.html">Motor Check →</a>
</nav>
