# OPD queue announcements

The `lo` (Keomany) and `lo-chanthavong` (Chanthavong) MP3 clips are original Luckxay HIS prompts synthesized in Microsoft Azure's Lao voices through [TTS For Free](https://ttsforfree.com/en/voice-library/lao/). The generated audio is used under the provider's [Terms of Service](https://ttsforfree.com/en/terms/). Only fixed phrases and individual digits were submitted to generate the clips. The running HIS plays the bundled files locally.

The formal Keomany announcement uses `lo/formal-ticket.mp3` for “ຂໍເຊີນຄິວໝາຍເລກ ເອ” and `lo/formal-room.mp3` for “ກະລຸນາເຂົ້າຫ້ອງກວດເບີ”. It uses the same digit and thank-you clips as the standard Keomany announcement.

`scripts/generate-opd-queue-voice.mjs` can regenerate the clips using Azure Speech.
