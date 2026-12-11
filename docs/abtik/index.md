---
layout: default
title: 'Abtik: Line Tracing Kit with Nano-MCB10A'
description: Meet Abtik, the eight-sensor line tracing kit built around the Nano-MCB10A.
permalink: /abtik/
---

# Abtik: Line Tracing Kit with Nano-MCB10A

Abtik is an eight-sensor line tracing kit built around the Nano-MCB10A. It uses a BTS7960 motor driver and a GearTech SINAG eight-channel line sensor. A Kaiju Gaoneng LiPo HV 2S battery keeps the build light while powering the drivetrain. At around 230 g or less, it pairs a sturdy ABS chassis with glass-fiber rods to keep weight down for quick turns. Wide silicone wheels provide grip as the robot changes direction.

## At a glance

| Specification | Abtik |
| --- | --- |
| Controller board | Nano-MCB10A |
| Motor driver | BTS7960 |
| Line sensor | GearTech SINAG, eight channels |
| Battery | Kaiju Gaoneng LiPo HV 2S |
| Weight | Approximately 230 g or less |
| Motor speed | Approximately 1,500–1,800 RPM |
| Wheels | 34 mm × 40 mm silicone wheels (40 mm wide) |
| Chassis | ABS with glass-fiber rods |

## Guides

The Abtik field handbook is available in the **Guide** tab of Track Lab.

## Credits

<div class="abtik-credit-logos">
  <span class="abtik-credit-logo abtik-credit-logo--twentynine">
    <img src="{{ '/assets/images/twentynine-robotics-logo.svg' | relative_url }}" alt="Twentynine Robotics" width="120" height="120" loading="lazy">
  </span>
  <a class="abtik-credit-logo" href="https://www.facebook.com/geartechrobots">
    <img src="{{ '/assets/images/abtik/geartech-robots-trading.png' | relative_url }}" alt="GearTech Robots Trading on Facebook" width="152" height="152" loading="lazy">
  </a>
</div>

The original line-tracing code is courtesy of [GearTech Robots Trading](https://www.facebook.com/geartechrobots). Their Liksi Winning Programming method provided the foundation for Abtik's line-tracing firmware. Twentynine Robotics adapted that code for Abtik's eight-channel layout, added saved sensor calibration and short-gap recovery, and built the Track Lab simulator. Abtik follows the track using GearTech's **SINAG** line sensors.

## Abtik Track Lab

Practice PID tuning on the Basic and Advanced maps, or upload your own track. Edit the Arduino-style Setup and Program steps, then replay the run to see what the robot and its eight sensors are doing. Use the simulation as a guide when tuning your physical robot.

[Open Abtik Track Lab](track-lab/)

[Return to all products](../)
