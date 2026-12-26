# Wings Through Time

A full-screen picture show of aircraft from 1783 to today, made for a child to watch on an iPad. It rotates photos and short videos of 133 aircraft, in the air and on the ground. Each one has its name, year, country and a fun fact. 43 of the 56 videos play the real sound of the aircraft.

Every photo and video was looked at before it went in. None shows a crash, a disaster or a sad event, and the facts don't mention any.

## Put it on an iPad

The app needs a web address first (see "Give it a web address" below). Then, on the iPad:

1. Open the address in **Safari**.
2. Tap the **Share** button, then **Add to Home Screen**, then **Add**.
3. Open **Wings** from the Home Screen. It fills the whole screen.
4. Tap the screen, tap **Settings**, then **Save everything**. The show then works without the internet. It uses about 200 MB.

To keep a child inside the app, turn on **Guided Access** in the iPad's Settings, under Accessibility. If the screen goes dark during the show, set **Auto-Lock** to Never in the iPad's Settings, under Display & Brightness.

## Using it

- **Swipe** left or right to change aircraft.
- **Tap** the screen to show or hide the buttons.
- **Slide** the white knob under a video to move it back or forward. The sound follows.
- **Star** an aircraft to save it as a favorite.
- **Sound** starts after the first tap, because iPads block sound until someone touches the screen. The speaker button turns it on or off.
- **Hangar** shows every aircraft. Pick a time period, or tap one to see it now. **With sound** plays only the videos you can hear.
- **Settings** changes the speed, the order, photos or videos, and whether facts show.

## Give it a web address

The app is plain web files with nothing to build, so any web host works. With GitHub Pages: open the repository's **Settings**, then **Pages**, choose **Deploy from a branch**, pick **main** and **/ (root)**, and tap **Save**. On a free GitHub account the repository must be public.

To try it on a computer, run `python3 -m http.server` in this folder and open `http://localhost:8000`.

## Add an aircraft

1. Add a line to `data/aircraft.json` with its id, name, year, country, kind and fact.
2. Put the photo in `media/photos` (about 1920 pixels wide) and a small copy in `media/thumbs` (480 by 320). Videos go in `media/videos` as H.264 MP4 files with no sound, plus a still picture for `poster`. The sound, if any, is a separate `.m4a` file in `media/sounds`, listed as `audio`. Give a changed file a new name, because devices keep the old one.
3. Add a line to `data/media.json` for each photo or video, with its credit, license and source.
4. Run `python3 tools/check.py`. It finds missing files, missing credits and sad words. It can't see pictures, so look at every new one yourself.

If you change `index.html`, `css`, `js` or `data`, devices pick up the new version by themselves. The app looks every 10 minutes while it is online, and reloads between two pictures. If sound is playing, it waits until the app is reopened, or until the early morning, because iPads need a new tap for sound after a reload. A device that saved everything also saves new photos, videos and sounds by itself.

## Where the pictures come from

- **NASA** photos and videos are in the public domain. NASA does not endorse this app.
- **Smithsonian National Air and Space Museum** photos are from Smithsonian Open Access (CC0).

The app lists the source of every picture under Settings, "Photo and video credits". The collection leans toward American aircraft because these two libraries do. The videos and their sounds all come from NASA. Sounds were evened out in volume. Some videos stay silent because the original had music, talking or no sound.

The fonts, B612 and Barlow Condensed, use the SIL Open Font License.
