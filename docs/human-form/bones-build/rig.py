"""The rig's rest joints as explorer.html has them: body.bin's own joints (the build moves the shoulder's centre out; see body-build/build.py)."""


def explorer_rest(B):
    """B from common.read_body -> REST (n x 3), a copy"""
    return B['REST'].copy()
