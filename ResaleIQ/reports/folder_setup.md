# Dataset Staging

The original CSV files remain in `datasets/` and byte-identical copies are stored in `datasets/raw/` for the repeatable analysis pipeline. Processing writes only to `datasets/processed/`; the source files are not overwritten.
