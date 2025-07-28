# AIS-Forecaster

Machine learning project for predicting vessel positions using AIS (Automatic Identification System) data.

## Overview

This project predicts future positions of vessels up to 5 days ahead using historical AIS data from January to May 2024. The model accounts for factors like congestion, port calls, and other events affecting vessel journeys.

## Dataset

- **Training data**: AIS positions for 689 vessels (20-minute intervals)
- **Test data**: 216 vessels for evaluation
- **Optional data**: Vessel schedules, port information, and vessel metadata

## Evaluation

Predictions are evaluated using weighted mean geodetic distance:
- 0-1 day: 30% weight
- 1-2 days: 25% weight  
- 2-3 days: 20% weight
- 3-4 days: 15% weight
- 4-5 days: 10% weight

## Project Structure

- `EDA/` - Exploratory data analysis notebooks
- `Historic/` - Previous model iterations
- `Testing/` - Model testing and validation
- `Submissions/` - Competition submissions
- `Vizualizations/` - Data visualization tools
- `USE THIS.ipynb` - Main working notebook

## Usage

Run the main analysis in `USE THIS.ipynb` to see the current model implementation and results.