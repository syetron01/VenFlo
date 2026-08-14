# PedPy: Pedestrian Trajectory Analyzer

Useful links: [Python Packages](https://pypi.org/project/pedpy) \| [Source Repository](https://github.com/PedestrianDynamics/pedpy) \| [Issues](https://github.com/PedestrianDynamics/pedpy/issues) \| [Discussions](https://github.com/PedestrianDynamics/pedpy/discussions) PedPy is an open source, MIT-licensed [Python](https://www.python.org/) library for pedestrian movement analysis. It provides a high-level interface for extracting fundamental measurements from trajectory data. Basic measures as velocity, flow, and density can directly be computed and then combined to obtain fundamental diagrams. Additionally, PedPy provides functionalities to compute density and velocity profiles.

## Install PedPy

PedPy can directly be installed from PyPI via:

```text
pip install pedpy
```

## Cite PedPy

If you use PedPy in your work, please cite it with the following information from Zenodo.

```text
@software{schrodter_2026_21476844,
author       = {Schrödter, Tobias and
The PedPy Development Team},
title        = {PedPy - Pedestrian Trajectory Analyzer},
month        = jul,
year         = 2026,
publisher    = {Zenodo},
version      = {v1.5.1},
doi          = {10.5281/zenodo.21476844},
url          = {https://doi.org/10.5281/zenodo.21476844},
}
```

Information to all versions of PedPy can be found on [Zenodo](https://zenodo.org/doi/10.5281/zenodo.7194992). [![](https://zenodo.org/badge/DOI/10.5281/zenodo.7194992.svg)](https://doi.org/10.5281/zenodo.7194992) To find your installed version of PedPy, you can run:

```text
import pedpy
print(pedpy.__version__)
```

![](_images/getting_started.svg) Getting Started New to PedPy? Check out the getting started guide. It show cases a first analysis done with PedPy. [To the getting started guide](getting_started.html) ![](_images/user_guide.svg) User Guide The user guide shows more detailed applications and provides an overview of the capabilities of PedPy. [To the user guide](user_guide.html) ![](_images/api_reference.svg) API Reference A detailed description of PedPy’s API. It explains the provided functions and their parameters. [To the reference guide](api/index.html) ![](_images/developer_guide.svg) Developer Guide Want to help improving PedPy? The developer guides explains, how you can help us to make PedPy better. [To the development guide](developer_guide.html)
