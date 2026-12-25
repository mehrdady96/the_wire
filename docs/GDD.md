# THE WIRE — Game Design Document

**Version:** 0.1
**Date:** December 25, 2026
**Status:** In Development

## 1. Game Overview

- Title: THE WIRE
- Genre: Endless Survival
- Perspective: Third-person 3D
- Engine: Three.js
- Game Jam Theme: Loss of Control
- Required Object: Rope

## 2. Core Concept

The player controls a tightrope walker travelling across an endless, deteriorating rope suspended above dangerous environments.

Moving too quickly makes maintaining balance increasingly difficult. Moving too slowly increases exposure to rope deterioration and the risk of rope failure.

## 3. Player Objective

Survive for as long as possible and achieve the highest possible travel distance.

There are no levels or finish lines.

## 4. Controls

- W: Move forward
- S: Move backward
- A: Balance left
- D: Balance right

## 5. Core Mechanics

- Movement speed
- Player balance
- Rope deterioration
- Rope failure
- Falling
- Distance tracking

## 6. Environment

The environment changes every 100 meters.

- Urban skyscrapers
- Forests
- Deep valleys
- Foggy mountains

Dense fog conceals the upcoming environment.

## 7. Visual Direction

- Cinematic stylized realism
- Camera directly behind the player
- Atmospheric fog
- Patched and deteriorating ropes
- Variations in rope material, texture and color

## 8. Technical Requirements

- Endless procedural environment
- Bounded memory consumption
- Dynamic chunk loading and unloading
- Stable frame rate
- Continuous rope geometry

## 9. Pending Design Decisions

- Balance calculation
- Rope deterioration formula
- Difficulty progression
- Wind mechanics
- Rope material properties
- Scoring system
- Audio design
- User interface
