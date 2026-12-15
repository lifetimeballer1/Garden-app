# Privacy

Garden AI keeps your garden on your device.

## What is stored, and where

Plants and bed plans, watering and soil-check records, rain logs, soil tests and inputs, compost records (both trackers), seed inventory, harvest, pest and fertilizer logs, journal notes, archived seasons and settings are saved in your browser's local storage on this device. The app has no accounts, no sign-in and no analytics. Nothing you enter is uploaded to a server run by the app's author.

## What leaves the device

Weather and place lookup do. To show a forecast, the app sends your saved latitude and longitude to [Open-Meteo](https://open-meteo.com/) (`api.open-meteo.com`). If you search for a town or ZIP code in setup or Settings, that search text goes to Open-Meteo's geocoding service (`geocoding-api.open-meteo.com`) to find its coordinates; nothing is sent until you tap Find. Open-Meteo does not need an API key. Its own privacy terms apply to those requests. If you use "Use device location", the coordinates come from your device's location service and are sent in the same way as the forecast.

The app makes no other network requests from its pages. The service worker only fetches the app's own files for offline use.

## Backups

"Export full backup" (More → Settings → Offline and records) writes a JSON file to your device with your full garden record; harvest and journal CSV exports contain those records. None of these files is encrypted. Keep it somewhere private, and do not share it unless you mean to.

## Deleting your data

"Reset local data" in More clears everything the app stores on this device. It does not delete any backup files you have exported.

## Changes

This note describes the app as released. If the app starts sending data anywhere else, this file must be updated before that change is released.
