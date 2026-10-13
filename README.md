# AIS-Forecaster

This was a group project in TDT4173 Modern Machine Learning in Practice at NTNU, autumn 2024, run as a Kaggle competition. We got AIS data (position, speed, course, heading and navigational status) for 689 vessels from January to May 2024. The task was to predict where 216 of them would be at given times, up to five days ahead. The score is the mean geodesic distance between predicted and true positions, weighted by how far ahead the prediction is (30% for the first day, then 25, 20, 15 and 10%).

`USE THIS.ipynb` contains the final pipeline. First it cleans the data: it drops vessels that never move, replaces the "not available" codes for course and heading and interpolates them, and replaces port IDs that don't fit with the nearest port. Then it builds features. These include whether the ship is moored, time of day, lagged position, speed and course, Cartesian coordinates, and the port the ship is probably heading to. That port is taken from the schedules where they exist, and otherwise guessed from ports the ship has been moored at before. The last five days of each vessel are held out for validation and testing. A multi-output LightGBM model for latitude and longitude is compared against a baseline that just predicts the last known position, and SHAP is used to look at the worst predictions.

The other folders hold exploration and earlier attempts (linear regression, random forest, KNN, AutoGluon, polar coordinates, seasonality, shipping-lane classification):

```
EDA/             exploration of the AIS, vessel, port, schedule and test data
Historic/        older versions of the main notebook
Testing/         side experiments
Submissions/     notebooks from earlier submissions
Vizualizations/  map plots of vessel tracks
Instructions/    task description, dataset definitions and the Kaggle metric
USE THIS.ipynb   final pipeline
```

## Running it

The data isn't in the repo. Put the competition files (`ais_train.csv`, `ais_test.csv`, `ports.csv`, `schedules_to_may_2024.csv`) in a `data/` folder next to the notebook and install `requirements.txt`. The validation scores aren't saved in the notebook outputs, so you have to run it to get numbers.
