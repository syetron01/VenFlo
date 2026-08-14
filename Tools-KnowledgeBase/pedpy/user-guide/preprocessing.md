# Preprocessing

Pedpy provides functions for preprocessing:

1.  Outlier detection
2.  Correcting invalid trajectories

## Outlier detection

PedPy provides a function that detects and corrects outliers and also detects vertical displacements within the trajectory, which occur when the tracking of a person is interrupted and the tracker continues tracking something else instead. The algorithm for detecting outliers splits the trajectory into multiple dataframes, one per person, and calculates the distance between each pair of consecutive points. The expected distance d is defined as the 99% quantile of the distances between all consecutive points, multiplied by the tolerance t. \\ d = t \* q\_{0.99} \\

### tolerance:

The tolerance parameter can be chosen manually. A low value for this parameter means a low tolerance for potential outliers, which can be useful in trajectories where pedestrians’ speed stays within a similar range. If pedestrian speed varies, for example in bottleneck experiments, the tolerance should be chosen higher. A value between 2 and 10 should cover most cases. If an outlier is detected, the program checks whether there are consecutive outliers. Since the distance can no longer be used as an indicator, the function searches for the next frame within a realistic range r. Every subsequent frame that is not within this range is also considered an outlier, and the factor n is increased by one. In this case, as points should not be considered valid again by accident, the tolerance t’ is much smaller. \\ r = n \* t' \* q\_{0.99} \\

### quantile:

Like the tolerance, the quantile for the expected distance can also be chosen manually. This also influences the tolerance. For every part of the trajectory, where anomalies were detected, the corresponding person id and frames, where outlier occurred, are put into the log output. Outliers in the middle of the trajectory are corrected by interpolating the incorrect points as a straight line between the two correct points before and after the outlier occurs. Outliers at the beginning or at the end are extrapolated in the average direction of the trajectory.

```text
trajectory_data = pedpy.load_trajectory(
trajectory_file=pathlib.Path("demo-data/preprocessing/uni_corr_500_08_modified.txt"),
default_unit=pedpy.TrajectoryUnit.METER,
)
trajectory_data_corrected, changed_index_orig, changed_index_new = pedpy.detect_anomalies_in_trajectories(
trajectory_data, tolerance=6, quantile=0.98
)
```

```text
INFO - Outliers found: personID 55 at frames [2018]
```

```text
INFO - Outliers found: personID 89 at frames [438]
```

```text
INFO - Outliers found: personID 123 at frames [3081, 3082, 3083, 3084, 3085, 3086, 3087]
```

```text
INFO - Outliers found: personID 209 at frames [479, 480, 481, 482, 483, 484, 485, 486, 487, 488, 489, 490]
```

```text
INFO - Outliers found: personID 210 at frames [1387, 1388, 1389]
```

```text
INFO - Outliers found: personID 211 at frames [1186, 1187, 2055, 2056, 2057, 2058, 2059, 2060, 2061, 2062, 2063, 2064, 2065, 2066, 2067, 2068, 2069, 2070, 2071, 2072, 2073, 2074, 2075, 2076, 2077, 2078]
```

```text
INFO - Outliers found: personID 221 at frames [2063, 2064, 2065, 2066, 2067]
```

```text
INFO - Trajectory with personID 422 has to many invalid points and cannot be corrected
```

```text
INFO - Trajectory with personID 422 will be returned unchanged
```

```text
INFO - Outliers found: personID 463 at frames [350, 713, 714, 715, 750, 751, 752, 753, 754, 755, 756, 757, 758, 759, 760, 761, 762, 763, 764, 765, 766]
```

### Invalid trajectories

If in a trajectory data set of a single person id more that certain percentage of all frames were considered outliers, this part of the trajectory is considered invalid.

#### percentage_invalid:

This percentage mentioned above can be chosen manually by the percentage_invalid parameter, an integer parameter between 1 and 100. The default value is 20%.

#### deleting:

The function provides the bool parameter deleting, where the user can determine, that invalid data sets should be removed in the returned trajectory.

### Focus on displacement detection

#### displacements_only:

It is possible to filter only for displacements in the trajectory by setting displacements_only = True. In this case, anomalies that do not occur at the very beginning or the very end are ignored, and the trajectory data of the affected person ID is only cropped after a displacement. If outliers occur at the very beginning, they are removed as well.

```text
trajectory_data_jumps_only, index_orig, index_new = pedpy.detect_anomalies_in_trajectories(
trajectory_data, displacements_only=True
)
```

```text
INFO - Frames in trajectory with original personID 55 were cropped after frame 2017
```

```text
INFO - Frames in trajectory with original personID 209 were cropped after frame 478
```

```text
INFO - Frames in trajectory with original personID 210 were cut before frame 1389
```

```text
INFO - Frames in trajectory with original personID 211 were cut before frame 1188 and after frame 2054
```

```text
INFO - Trajectory with personID 422 has to many invalid points and cannot be corrected
```

```text
INFO - Trajectory with personID 422 will be returned unchanged
```

```text
INFO - Frames in trajectory with original personID 463 were cut before frame 351 and after frame 749
```

### Other parameters

In the following description the term trajectory means the trajectory data of a single person id.

#### max_length:

An integer value. Sometimes it may happen that a few outliers occur directly one after another without a jump back to the correct trajectory. The max_length parameter defines how many frames long these consecutive outliers can be before the program checks whether this indicates a vertical displacement in the trajectory. The default value is 8.

#### critical_length_traj:

The minimum length a trajectory can have. This integer value is only relevant in cases where it seems that there is a displacement in the trajectory. If the supposed displacement happens before the number of previous frames can be considered a trajectory in its own right, every frame before the detected anomaly is assumed to be an outlier. If the minimum length has already been reached, the trajectory is cropped at the displacement. The default value is 10% of the trajectory’s length.

```text
traj_data_low_tolerance = pedpy.detect_anomalies_in_trajectories(
trajectory_data, tolerance=3, quantile=0.95, percentage_invalid=20, deleting=True, max_length=10
)[0]
```

```text
INFO - Outliers found: personID 3 at frames [144, 145, 146, 147, 148, 149, 150, 151]
```

```text
INFO - Outliers found: personID 11 at frames [86, 87, 88, 89, 90, 91, 92, 93]
```

```text
INFO - Outliers found: personID 29 at frames [3324, 3325]
```

```text
INFO - Outliers found: personID 55 at frames [2018]
```

```text
INFO - Outliers found: personID 59 at frames [1182, 1183]
```

```text
INFO - Outliers found: personID 67 at frames [124, 125, 126, 127, 128, 129, 130, 131]
```

```text
INFO - Outliers found: personID 89 at frames [438]
```

```text
INFO - Outliers found: personID 117 at frames [1184, 1185]
```

```text
INFO - Outliers found: personID 123 at frames [3081, 3082, 3083, 3084, 3085, 3086, 3087]
```

```text
INFO - Outliers found: personID 204 at frames [156, 157, 158]
```

```text
INFO - Outliers found: personID 209 at frames [479, 480, 481, 482, 483, 484, 485, 486, 487, 488, 489, 490]
```

```text
INFO - Outliers found: personID 210 at frames [1387, 1388, 1389]
```

```text
INFO - Outliers found: personID 211 at frames [1186, 1187, 2055, 2056, 2057, 2058, 2059, 2060, 2061, 2062, 2063, 2064, 2065, 2066, 2067, 2068, 2069, 2070, 2071, 2072, 2073, 2074, 2075, 2076, 2077, 2078]
```

```text
INFO - Outliers found: personID 221 at frames [2063, 2064, 2065, 2066, 2067, 2068, 2069, 2070]
```

```text
INFO - Outliers found: personID 227 at frames [2136, 2137, 2138]
```

```text
INFO - Outliers found: personID 255 at frames [3178, 3179, 3180]
```

```text
INFO - Outliers found: personID 260 at frames [2905]
```

```text
INFO - Outliers found: personID 262 at frames [140, 141, 142, 143, 144]
```

```text
INFO - Outliers found: personID 268 at frames [2183, 2184, 2185]
```

```text
INFO - Outliers found: personID 282 at frames [2151, 2152, 2153]
```

```text
INFO - Outliers found: personID 370 at frames [111, 112, 113, 114, 115, 116, 117, 118, 119, 120, 121, 122, 123, 124, 125, 126, 127]
```

```text
INFO - Outliers found: personID 413 at frames [1722, 1838, 1839]
```

```text
INFO - Trajectory with personID 422 has to many invalid points and cannot be corrected
```

```text
INFO - Trajectory with personID 422 was deleted
```

```text
INFO - Outliers found: personID 463 at frames [350, 713, 714, 715, 750, 751, 752, 753, 754, 755, 756, 757, 758, 759, 760, 761, 762, 763, 764, 765, 766]
```

### Compare original and corrected trajectory

The function returns a corrected copy of the input trajectory data. Furthermore, it returns two lists: the first contains all person ids of the parts of the original trajectory where anomalies were found, and the second contains the corresponding person IDs of the corrected trajectory. In most cases, these are the same; only if some person IDs were deleted do subsequent person IDs shift. These lists can be used to plot the trajectory segments to get an impression of the outliers and how they were corrected. The black line represents the original trajectory, and the blue line represents the corrected one.

```text
walk_area = pedpy.WalkableArea(
shapely.from_wkt(
"POLYGON ((10 -2, -10 -2, -10 7, 10 7, 10 -2), (9 6, -9 6, -9 5, 9 5, 9 6), (-9 -1, 9 -1, 9 0, -9 0, -9 -1))"
)
)
%config InlineBackend.figure_format = 'retina'
for i in range(len(changed_index_orig)):
original_trajectory = trajectory_data.data[trajectory_data.data["id"] == changed_index_orig[i]]
trajectory_corrected = trajectory_data_corrected.data[trajectory_data_corrected.data["id"] == changed_index_new[i]]
pedpy.plot_trajectories(
traj=pedpy.TrajectoryData(data=original_trajectory, frame_rate=trajectory_data.frame_rate),
walkable_area=walk_area,
traj_width=1.75,
traj_color=PEDPY_PETROL,
).set_aspect("equal")
pedpy.plot_trajectories(
traj=pedpy.TrajectoryData(data=trajectory_corrected, frame_rate=trajectory_data.frame_rate),
walkable_area=walk_area,
traj_width=0.5,
traj_color=PEDPY_ORANGE,
).set_aspect("equal")
legend_elements = [
Line2D([0], [0], color=PEDPY_PETROL, lw=2, label="Original"),
Line2D([0], [0], color=PEDPY_ORANGE, lw=2, label="Corrected"),
]
plt.legend(handles=legend_elements, bbox_to_anchor=(1, 1), fontsize=8)
plt.xlabel(f"personID {changed_index_orig[i]} / {changed_index_new[i]}")
plt.show()
```

[![](_images/f3b799cfa668dd1263721adbbec3efeb3958ed8ffaa1cfb65a51f822e3645e54.png)](_images/f3b799cfa668dd1263721adbbec3efeb3958ed8ffaa1cfb65a51f822e3645e54.png) [![](_images/20104fa3e403eb9bc9362a77f46b3183b43f8dc601e70acd931527ad6f2c4584.png)](_images/20104fa3e403eb9bc9362a77f46b3183b43f8dc601e70acd931527ad6f2c4584.png) [![](_images/c1889a6730fc4e2f429d2ae0fc78017db61169dd66d42e0c25f3e21f9ef7bcbf.png)](_images/c1889a6730fc4e2f429d2ae0fc78017db61169dd66d42e0c25f3e21f9ef7bcbf.png) [![](_images/78695408bb52dec362c782a1c02f5d5166b74b8159e3b345624c25fdeadf2197.png)](_images/78695408bb52dec362c782a1c02f5d5166b74b8159e3b345624c25fdeadf2197.png) [![](_images/b4b59986f0b72b1b4f41efb470cc0db489c9306dcc2c4206b92ce71f92446352.png)](_images/b4b59986f0b72b1b4f41efb470cc0db489c9306dcc2c4206b92ce71f92446352.png) [![](_images/47fcd60e2fa476502bf23da62a92801cdff6b38411c3fbf972d3b53f5cc6d336.png)](_images/47fcd60e2fa476502bf23da62a92801cdff6b38411c3fbf972d3b53f5cc6d336.png) [![](_images/4d67ea3dac56fc5657ded9c23aafc22bf056e77afd88aa4cd6b4fe1d5f7a5fac.png)](_images/4d67ea3dac56fc5657ded9c23aafc22bf056e77afd88aa4cd6b4fe1d5f7a5fac.png) [![](_images/5e0be72fafd8223b94638b0377fbfdf59037ac8cd6173bf66807333ef1065348.png)](_images/5e0be72fafd8223b94638b0377fbfdf59037ac8cd6173bf66807333ef1065348.png) [![](_images/382941d1c643e67d25feeea09b0b50f8d3a9c4642d74c1c5c73d78b631d9cf0f.png)](_images/382941d1c643e67d25feeea09b0b50f8d3a9c4642d74c1c5c73d78b631d9cf0f.png)

## Correct invalid trajectories

When working with head trajectories, participants may occasionally lean over obstacles. As a result, their trajectories can leave the walkable area for some frames, and this data cannot be processed by PedPy. To address this, there is a function that moves trajectory points that lay inside a wall or too close to it. The distance that should remain between the point and the wall afterwards is calculated by linear interpolation. The new distance lies within the interval between min_distance and max_distance: \\ d' = (d-b)\*{(e-s) \over (e-b)}+s \\

- d’ is the new distance to the wall
- d is the original distance to the wall
- b corresponds to back_distance
- s corresponds to min_distance
- e corresponds to max_distance

[![](_images/parameters_preprocessing.png)](_images/parameters_preprocessing.png) If a point lies inside the geometry or too close to it, it will be pushed outward. The distance interval for these points starts at back_distance, which must be negative because it represents the maximum depth inside the wall, and ends at max_distance. Points located deeper inside an obstacle are assigned a smaller new distance than points located near the boundary of the interval. For example, a point, which lays deep inside an obstacle will receive a new distance close to min_distance, which represents the minimum possible value for new_distance. A point that is already outside the obstacle but needs to be adjusted for smoother results will also receive a new distance, but this value will be only slightly larger than its original distance. It is essential that max_distance is larger than min_distance, and that back_distance is negative. Depending on the geometry and the parameter values, it can also be beneficial to buffer the geometry beforehand to create thicker walls. If the walls are too thin, the function may accidentally move a point to the wrong side. The function returns a pedpy.TrajectoryData, either the corrected version of the trajectory or the original trajectory, if the original trajectory was valid and a list with all person IDs that contained invalid trajectory points.

```text
trajectory_data = pedpy.load_trajectory(
trajectory_file=pathlib.Path("demo-data/preprocessing/030_c_56_h0_invalid.txt"),
default_unit=pedpy.TrajectoryUnit.METER,
)
walk_area = pedpy.WalkableArea(
[
(3.5, -2),
(3.5, 8),
(-3.5, 8),
(-3.5, -2),
],
obstacles=[
[
(-0.7, -1.1),
(-0.25, -1.1),
(-0.25, -0.15),
(-0.4, 0.0),
(-2.8, 0.0),
(-2.8, 6.7),
(-3.05, 6.7),
(-3.05, -0.3),
(-0.7, -0.3),
(-0.7, -1.0),
],
[
(0.25, -1.1),
(0.7, -1.1),
(0.7, -0.3),
(3.05, -0.3),
(3.05, 6.7),
(2.8, 6.7),
(2.8, 0.0),
(0.4, 0.0),
(0.25, -0.15),
(0.25, -1.1),
],
],
)
print("Valid before: ", pedpy.is_trajectory_valid(traj_data=trajectory_data, walkable_area=walk_area))
valid_trajectory, invalid_person_ids = pedpy.correct_invalid_trajectories(
trajectory_data=trajectory_data,
walkable_area=walk_area,
min_distance_obst=0.01,
max_distance_obst=0.05,
back_distance_obst=-1,
min_distance_wall=0.01,
max_distance_wall=0.05,
back_distance_wall=-1,
)
print("Valid after: ", pedpy.is_trajectory_valid(traj_data=valid_trajectory, walkable_area=walk_area))
```

```text
Valid before:  False
```

```text
Valid after:  True
```

The values for min\_-/max\_- and back_distance are chosen differentially for walls around the geometry and for obstacles within it.

### Compare original and corrected trajectory

As the function also returns a list with all personIDS, that were invalid, it is possible to plot the trajectory segments before and after the correction. [![](_images/2fca83c84568a310cc8a784c6ee691dc6c5fa6630b724e898917e06377691dd0.png)](_images/2fca83c84568a310cc8a784c6ee691dc6c5fa6630b724e898917e06377691dd0.png) [![](_images/a0ed0e77604fbd6131dc4ceab18facf66ad2c58cc9a1fb8ad79f477aff28a1fa.png)](_images/a0ed0e77604fbd6131dc4ceab18facf66ad2c58cc9a1fb8ad79f477aff28a1fa.png) [![](_images/8fd7f8ebae624339f10711bee0afeb0713834db203862727720a01436548d1aa.png)](_images/8fd7f8ebae624339f10711bee0afeb0713834db203862727720a01436548d1aa.png) [![](_images/de6cd7fd1d1e362cb36b4c364af1835fe0b1070a71252ff3aeb56d9b47bc83c7.png)](_images/de6cd7fd1d1e362cb36b4c364af1835fe0b1070a71252ff3aeb56d9b47bc83c7.png) [![](_images/79d6d9a9b00330067f66e5067a88b332829f1e865ff6dacff60af81906d7c03f.png)](_images/79d6d9a9b00330067f66e5067a88b332829f1e865ff6dacff60af81906d7c03f.png) [![](_images/f2d2481cad340f0aac41090ec8155901251c24d0e2d2d0f61cadc5379a56f92c.png)](_images/f2d2481cad340f0aac41090ec8155901251c24d0e2d2d0f61cadc5379a56f92c.png) [![](_images/02e897927eaf06065ed62921d892a17df8f64e3bd005dcf2761deeb76ba51e16.png)](_images/02e897927eaf06065ed62921d892a17df8f64e3bd005dcf2761deeb76ba51e16.png) [![](_images/8849e92fcb3890b71bb8934e4b68725c30c9cabb464f03e7bae2e4304905ef9e.png)](_images/8849e92fcb3890b71bb8934e4b68725c30c9cabb464f03e7bae2e4304905ef9e.png) [![](_images/66c9bb9500d651ea5f0b2e6f19f37dcc960dadee081be80be025194d40ccccff.png)](_images/66c9bb9500d651ea5f0b2e6f19f37dcc960dadee081be80be025194d40ccccff.png) [![](_images/e5baffa3f23ea3b1fa5738f8872f4daa025666727ed37d57a54accc744bfdb43.png)](_images/e5baffa3f23ea3b1fa5738f8872f4daa025666727ed37d57a54accc744bfdb43.png) [![](_images/3f41b6d4e3c8386f55c24a8a64136793ffb1c1fc926458e3f4ff25fa614981ea.png)](_images/3f41b6d4e3c8386f55c24a8a64136793ffb1c1fc926458e3f4ff25fa614981ea.png) [![](_images/f40407a9c99603dc8b5d17d33bf169d51bfeb96d176dd5a64c5a2c1edd3a70e1.png)](_images/f40407a9c99603dc8b5d17d33bf169d51bfeb96d176dd5a64c5a2c1edd3a70e1.png) [![](_images/5db99a0609bc2ea2056e697a245fc917a33fed9aa192522a8b7d736ed5f9224b.png)](_images/5db99a0609bc2ea2056e697a245fc917a33fed9aa192522a8b7d736ed5f9224b.png) [![](_images/d1423fc890d66ec06fdda67f1c2cfb34c8d0e3361161480ab7f7e6dcd57a1e21.png)](_images/d1423fc890d66ec06fdda67f1c2cfb34c8d0e3361161480ab7f7e6dcd57a1e21.png) [![](_images/76bc08dda51ee3b8bb2e921aa39688002343a159bdd8325e28d9978916e6a648.png)](_images/76bc08dda51ee3b8bb2e921aa39688002343a159bdd8325e28d9978916e6a648.png) [![](_images/f799b7405363404f679cb2a8565085e6db75610074107d8f903ebe7c14392363.png)](_images/f799b7405363404f679cb2a8565085e6db75610074107d8f903ebe7c14392363.png) [![](_images/9d772f61bc8989b65065ec8c986fc26e0865277a83f935c861e1be45c269e962.png)](_images/9d772f61bc8989b65065ec8c986fc26e0865277a83f935c861e1be45c269e962.png) [![](_images/77706935890814c8d2b7bcef23378408c43dc32c6f83897f2a11089771ed3e50.png)](_images/77706935890814c8d2b7bcef23378408c43dc32c6f83897f2a11089771ed3e50.png) [![](_images/4c21967df18eff685243697dba36e16de24ac4138fb0b15f7b6048d0ae9ebd5d.png)](_images/4c21967df18eff685243697dba36e16de24ac4138fb0b15f7b6048d0ae9ebd5d.png) [![](_images/8725a63536ec958b236534bed80066b547c865bdc896a0fcb4cf9cd8cbced19b.png)](_images/8725a63536ec958b236534bed80066b547c865bdc896a0fcb4cf9cd8cbced19b.png) [![](_images/49dcba3a9416bededfeaf020eaee23bb4f4f3005a62dc852e952c1335131f5f0.png)](_images/49dcba3a9416bededfeaf020eaee23bb4f4f3005a62dc852e952c1335131f5f0.png) [![](_images/30364678e617150f98dc8e5e05a1ddaa8c7b436834e1272066dd679a7899ed17.png)](_images/30364678e617150f98dc8e5e05a1ddaa8c7b436834e1272066dd679a7899ed17.png) [![](_images/03639dd779d7a5992e4703683778e1ed411ff6c750e51ccad2233958b0dd7533.png)](_images/03639dd779d7a5992e4703683778e1ed411ff6c750e51ccad2233958b0dd7533.png) [![](_images/920059fca626aa8b28fcab41e7c40b2e54a8fed2380413eb30bdac1b9a4c3bf4.png)](_images/920059fca626aa8b28fcab41e7c40b2e54a8fed2380413eb30bdac1b9a4c3bf4.png) [![](_images/7a70cc447bc14c52d96463310e11a56e0d3287a99ac58be08d88889b04977cd0.png)](_images/7a70cc447bc14c52d96463310e11a56e0d3287a99ac58be08d88889b04977cd0.png) [![](_images/e98e5248c447ed306a6919e5479e44f1839ad06430f9a50006dabb2522fd526c.png)](_images/e98e5248c447ed306a6919e5479e44f1839ad06430f9a50006dabb2522fd526c.png) [![](_images/5fc09c8fd2bb315e7aefb8f3eea35fa478a3ae2285e1f7e8c73ddbc99682f986.png)](_images/5fc09c8fd2bb315e7aefb8f3eea35fa478a3ae2285e1f7e8c73ddbc99682f986.png) [![](_images/a7fa685b686be1011efbd5d8b1715601f383c77762f3920f8e74394de4cd7d90.png)](_images/a7fa685b686be1011efbd5d8b1715601f383c77762f3920f8e74394de4cd7d90.png) [![](_images/50b3a25c8e3e8ca96197f9f3cdbe8f50bbccd4893ca91f9ecf25fa1d7548f520.png)](_images/50b3a25c8e3e8ca96197f9f3cdbe8f50bbccd4893ca91f9ecf25fa1d7548f520.png) [![](_images/b84205eae1c7c446c6fbf6d7c9a2568f0c543473c223694c9d4e8ff4b354db1f.png)](_images/b84205eae1c7c446c6fbf6d7c9a2568f0c543473c223694c9d4e8ff4b354db1f.png) [![](_images/c065f58ce7a3adf3f34c1dcae5c46cb64c680128efe55a10b4e42a091e38561c.png)](_images/c065f58ce7a3adf3f34c1dcae5c46cb64c680128efe55a10b4e42a091e38561c.png) [![](_images/8f43e6a3d5bcfec348f185bd76a95b8a53d361ded89aa32a048858cbb257bdb6.png)](_images/8f43e6a3d5bcfec348f185bd76a95b8a53d361ded89aa32a048858cbb257bdb6.png) [![](_images/bd5ed96c64fe73fb6053c60bfeef660a8df15eb250b2dfcb5b4a6e546d33f385.png)](_images/bd5ed96c64fe73fb6053c60bfeef660a8df15eb250b2dfcb5b4a6e546d33f385.png) [![](_images/38ee10da2e36a61fb82537343a864ad97b9db6092a0ca7be4fe178b312c81c2c.png)](_images/38ee10da2e36a61fb82537343a864ad97b9db6092a0ca7be4fe178b312c81c2c.png) [![](_images/c923dc835738ff1f9d3ebbfae21dec420f88dccf71195fd9d42fbc3217ece179.png)](_images/c923dc835738ff1f9d3ebbfae21dec420f88dccf71195fd9d42fbc3217ece179.png) [![](_images/7230f96ff712b19e981683b497cfac9c0cee95fba3a3e68014fc12c0b932b569.png)](_images/7230f96ff712b19e981683b497cfac9c0cee95fba3a3e68014fc12c0b932b569.png) [![](_images/a377dfa813610589f0d18460121b1cc2f1a17d583343a1ee24ebaaf1cf6865c8.png)](_images/a377dfa813610589f0d18460121b1cc2f1a17d583343a1ee24ebaaf1cf6865c8.png) [![](_images/807dda94a2170df71818c1dfdbe60c9b1945e1cc57aaacc5ed8d43c3380587d1.png)](_images/807dda94a2170df71818c1dfdbe60c9b1945e1cc57aaacc5ed8d43c3380587d1.png) [![](_images/c49c4b2708a7d549fd5aa83f79bafbcf129e1a0fd417b605cdf8b969a51d1701.png)](_images/c49c4b2708a7d549fd5aa83f79bafbcf129e1a0fd417b605cdf8b969a51d1701.png) [![](_images/28a27add510aec94f2ad870ce3fa11d01afcd9174be6dec9c91576d08abecd05.png)](_images/28a27add510aec94f2ad870ce3fa11d01afcd9174be6dec9c91576d08abecd05.png) [![](_images/df00fa3730e5fbb6062cba09a4fc197fa8d17614037c3970fe8aa28f1a6e0ab3.png)](_images/df00fa3730e5fbb6062cba09a4fc197fa8d17614037c3970fe8aa28f1a6e0ab3.png) [![](_images/5756ab07f4d417f12854c9b7e21c39976bb167f065467cdf42860cd2fcc537ff.png)](_images/5756ab07f4d417f12854c9b7e21c39976bb167f065467cdf42860cd2fcc537ff.png) [![](_images/c25dbe630f8b97a9fecd3f52afbc551135f2402ef544835f1d6196c695b5b655.png)](_images/c25dbe630f8b97a9fecd3f52afbc551135f2402ef544835f1d6196c695b5b655.png) [![](_images/58386bd0d612d131dd7d42a28995bc56521d58e5ac6a38a5a61956bd671096cc.png)](_images/58386bd0d612d131dd7d42a28995bc56521d58e5ac6a38a5a61956bd671096cc.png) [![](_images/1be501429bc44435e4705a7e82b0fd26fc58c0cea0a342b4260e6058fd7cdbe5.png)](_images/1be501429bc44435e4705a7e82b0fd26fc58c0cea0a342b4260e6058fd7cdbe5.png) [![](_images/e156a9f01d2772b515f859cb64dbd637152f706aa09b3ae41a65ab1c74e76fa6.png)](_images/e156a9f01d2772b515f859cb64dbd637152f706aa09b3ae41a65ab1c74e76fa6.png) [![](_images/742f3be652ad8f3083b7f904c4c1e6d5f3282897ecab384db6f3d20dc5f579c5.png)](_images/742f3be652ad8f3083b7f904c4c1e6d5f3282897ecab384db6f3d20dc5f579c5.png) [![](_images/d1e45953c9d71436a49b1058dc3382cafd838023ca5c10108426df4e8e81fd23.png)](_images/d1e45953c9d71436a49b1058dc3382cafd838023ca5c10108426df4e8e81fd23.png) [![](_images/45bed8f819f9544a5a212cbaa39ee7f4f04e60abfaa79d0296352942d0bc891a.png)](_images/45bed8f819f9544a5a212cbaa39ee7f4f04e60abfaa79d0296352942d0bc891a.png) [![](_images/c92e1ca8ff523674d65511b0b2ac272445ea604fb6a573352e09b12341a328d5.png)](_images/c92e1ca8ff523674d65511b0b2ac272445ea604fb6a573352e09b12341a328d5.png) [![](_images/2945790dc75a82c78cd4d94987efe58f6cd7e0c2e3193489e57bd5bb12c597cb.png)](_images/2945790dc75a82c78cd4d94987efe58f6cd7e0c2e3193489e57bd5bb12c597cb.png) [![](_images/2f600404dc0d96188bb9ee286491c3b43cffbee3d8cf1bd104cb4c5095752582.png)](_images/2f600404dc0d96188bb9ee286491c3b43cffbee3d8cf1bd104cb4c5095752582.png) [![](_images/7f76095d3d24f9108bd3f29558f372a061f68094ca6c1451cb0904692a74c8f0.png)](_images/7f76095d3d24f9108bd3f29558f372a061f68094ca6c1451cb0904692a74c8f0.png) [![](_images/ac7e1312c41270dea496f6e001ccebd415fff2a930bbbcfeeab8bdf08f2f1142.png)](_images/ac7e1312c41270dea496f6e001ccebd415fff2a930bbbcfeeab8bdf08f2f1142.png) [![](_images/aee5bbd441c4d96c2fb9504a3b91e32ecadf0e2b4baa65fbc8d96ae125122f08.png)](_images/aee5bbd441c4d96c2fb9504a3b91e32ecadf0e2b4baa65fbc8d96ae125122f08.png) [![](_images/cccef1a477e2502a4a941cd78d61c4b279053cf90b85860346f96e98139b0e78.png)](_images/cccef1a477e2502a4a941cd78d61c4b279053cf90b85860346f96e98139b0e78.png) [![](_images/a324408dfa7db20e9e175608a949894360283601bc8fe509031da8392df9ee1b.png)](_images/a324408dfa7db20e9e175608a949894360283601bc8fe509031da8392df9ee1b.png) [![](_images/28a8112163300f0af42b83f370dfd1cfffd0e07247bc0583a0c99f0b4a8f0300.png)](_images/28a8112163300f0af42b83f370dfd1cfffd0e07247bc0583a0c99f0b4a8f0300.png) [![](_images/5fcccf56660d2af97dd3783bbd9e2d902cde4a36bef75901522f75dda2b949e9.png)](_images/5fcccf56660d2af97dd3783bbd9e2d902cde4a36bef75901522f75dda2b949e9.png) [![](_images/4b2d025891e9c4da51860068711cb52e5d5755172734d0b39e2fbfd1cde8d712.png)](_images/4b2d025891e9c4da51860068711cb52e5d5755172734d0b39e2fbfd1cde8d712.png) [![](_images/1a39b34cf37ee3896472cec703b0523674709077c19fe975ca2bd3c5ea88fc5b.png)](_images/1a39b34cf37ee3896472cec703b0523674709077c19fe975ca2bd3c5ea88fc5b.png) [![](_images/0a7ea31ed022e2548120176fd80fc88d578a70d1aa2e503267e51a05cd7cdd78.png)](_images/0a7ea31ed022e2548120176fd80fc88d578a70d1aa2e503267e51a05cd7cdd78.png) [![](_images/9baa6ad0b035bf43d31fe2f6fc3ee27b6fb4900eb91765af9ab321019310bc12.png)](_images/9baa6ad0b035bf43d31fe2f6fc3ee27b6fb4900eb91765af9ab321019310bc12.png) [![](_images/c4e627857a72a569b8e439de2afd308917067f60b58f6215c436645805462247.png)](_images/c4e627857a72a569b8e439de2afd308917067f60b58f6215c436645805462247.png)
