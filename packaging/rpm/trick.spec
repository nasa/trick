Name:           trick
# Version is supplied by the caller: rpmbuild --define "_version X.Y.Z" -ba trick.spec
# (CI derives it from the GitHub release tag; see .github/workflows/publish_packages.yml)
Version:        %{_version}
Release:        1
Summary:        Contains the bin, include, and lib64 directories in the NASA Trick Simulation Development Framework necessary to run Trick-based simulations.

License:        National Aeronautics and Space Administration (NASA)
URL:            https://github.com/nasa/%{name}
Source0:        https://github.com/nasa/%{name}/archive/refs/tags/%{version}.tar.gz

Requires:       bison clang flex git llvm make maven swig cmake clang-devel gcc gcc-c++ java-11-openjdk-devel libxml2-devel llvm-devel llvm-static ncurses-devel openmotif openmotif-devel perl perl-Digest-MD5 udunits2 udunits2-devel which zlib-devel gtest-devel libX11-devel libXt-devel python3-devel diffutils hdf5-devel gsl-devel

BuildRequires:  bison clang flex git llvm make maven swig cmake clang-devel gcc gcc-c++ java-11-openjdk-devel libxml2-devel llvm-devel llvm-static ncurses-devel openmotif openmotif-devel perl perl-Digest-MD5 udunits2 udunits2-devel which zlib-devel gtest-devel libX11-devel libXt-devel python3-devel diffutils hdf5-devel gsl-devel

%description
This package contains the necessary directories from the NASA Trick Simulation Development Framework, specifically "bin", "include", "libexec", "er7_utils" and "lib64", required for running Trick-based simulations.

%prep
%setup -n trick-%{version}

%install
./configure --prefix=/usr/trick
make -j20
mkdir -p %{buildroot}/usr/trick
cp -r bin     %{buildroot}/usr/trick/
cp -r include %{buildroot}/usr/trick/
cp -r lib64   %{buildroot}/usr/trick/
cp -r libexec %{buildroot}/usr/trick/
cp -r share   %{buildroot}/usr/trick/
mkdir -p %{buildroot}/usr/trick/trick_source/er7_utils/integration/rk2_heun/include
mkdir -p %{buildroot}/usr/trick/trick_source/er7_utils/integration/position_verlet/include
mkdir -p %{buildroot}/usr/trick/trick_source/er7_utils/integration/mm4/include
mkdir -p %{buildroot}/usr/trick/trick_source/er7_utils/integration/rk4/include
mkdir -p %{buildroot}/usr/trick/trick_source/er7_utils/integration/rkg4/include
mkdir -p %{buildroot}/usr/trick/trick_source/er7_utils/integration/rkn4/include
mkdir -p %{buildroot}/usr/trick/trick_source/er7_utils/integration/beeman/include
mkdir -p %{buildroot}/usr/trick/trick_source/er7_utils/integration/velocity_verlet/include
mkdir -p %{buildroot}/usr/trick/trick_source/er7_utils/integration/symplectic_euler/include
mkdir -p %{buildroot}/usr/trick/trick_source/er7_utils/integration/euler/include
mkdir -p %{buildroot}/usr/trick/trick_source/er7_utils/integration/core/include
mkdir -p %{buildroot}/usr/trick/trick_source/er7_utils/integration/abm4/include
mkdir -p %{buildroot}/usr/trick/trick_source/er7_utils/integration/rk2_midpoint/include
mkdir -p %{buildroot}/usr/trick/trick_source/er7_utils/integration/rkf78/include
mkdir -p %{buildroot}/usr/trick/trick_source/er7_utils/integration/nl2/include
mkdir -p %{buildroot}/usr/trick/trick_source/er7_utils/integration/rkf45/include
mkdir -p %{buildroot}/usr/trick/trick_source/er7_utils/trick/integration/include
mkdir -p %{buildroot}/usr/trick/trick_source/er7_utils/trick/include
mkdir -p %{buildroot}/usr/trick/trick_source/er7_utils/interface/include
mkdir -p %{buildroot}/usr/trick/trick_source/er7_utils/math/include

cp trick_source/er7_utils/integration/rk2_heun/include/* %{buildroot}/usr/trick/trick_source/er7_utils/integration/rk2_heun/include
cp trick_source/er7_utils/integration/position_verlet/include/* %{buildroot}/usr/trick/trick_source/er7_utils/integration/position_verlet/include
cp trick_source/er7_utils/integration/mm4/include/* %{buildroot}/usr/trick/trick_source/er7_utils/integration/mm4/include
cp trick_source/er7_utils/integration/rk4/include/* %{buildroot}/usr/trick/trick_source/er7_utils/integration/rk4/include
cp trick_source/er7_utils/integration/rkg4/include/* %{buildroot}/usr/trick/trick_source/er7_utils/integration/rkg4/include
cp trick_source/er7_utils/integration/rkn4/include/* %{buildroot}/usr/trick/trick_source/er7_utils/integration/rkn4/include
cp trick_source/er7_utils/integration/beeman/include/* %{buildroot}/usr/trick/trick_source/er7_utils/integration/beeman/include
cp trick_source/er7_utils/integration/velocity_verlet/include/* %{buildroot}/usr/trick/trick_source/er7_utils/integration/velocity_verlet/include
cp trick_source/er7_utils/integration/symplectic_euler/include/* %{buildroot}/usr/trick/trick_source/er7_utils/integration/symplectic_euler/include
cp trick_source/er7_utils/integration/euler/include/* %{buildroot}/usr/trick/trick_source/er7_utils/integration/euler/include
cp trick_source/er7_utils/integration/core/include/* %{buildroot}/usr/trick/trick_source/er7_utils/integration/core/include
cp trick_source/er7_utils/integration/abm4/include/* %{buildroot}/usr/trick/trick_source/er7_utils/integration/abm4/include
cp trick_source/er7_utils/integration/rk2_midpoint/include/* %{buildroot}/usr/trick/trick_source/er7_utils/integration/rk2_midpoint/include
cp trick_source/er7_utils/integration/rkf78/include/* %{buildroot}/usr/trick/trick_source/er7_utils/integration/rkf78/include
cp trick_source/er7_utils/integration/nl2/include/* %{buildroot}/usr/trick/trick_source/er7_utils/integration/nl2/include
cp trick_source/er7_utils/integration/rkf45/include/* %{buildroot}/usr/trick/trick_source/er7_utils/integration/rkf45/include
cp trick_source/er7_utils/trick/integration/include/* %{buildroot}/usr/trick/trick_source/er7_utils/trick/integration/include
cp trick_source/er7_utils/trick/include/* %{buildroot}/usr/trick/trick_source/er7_utils/trick/include
cp trick_source/er7_utils/interface/include/* %{buildroot}/usr/trick/trick_source/er7_utils/interface/include
cp trick_source/er7_utils/math/include/* %{buildroot}/usr/trick/trick_source/er7_utils/math/include

%files
/usr/trick/bin
/usr/trick/include
/usr/trick/lib64
/usr/trick/libexec
/usr/trick/share
/usr/trick/trick_source/er7_utils/integration/rk2_heun/include
/usr/trick/trick_source/er7_utils/integration/position_verlet/include
/usr/trick/trick_source/er7_utils/integration/mm4/include
/usr/trick/trick_source/er7_utils/integration/rk4/include
/usr/trick/trick_source/er7_utils/integration/rkg4/include
/usr/trick/trick_source/er7_utils/integration/rkn4/include
/usr/trick/trick_source/er7_utils/integration/beeman/include
/usr/trick/trick_source/er7_utils/integration/velocity_verlet/include
/usr/trick/trick_source/er7_utils/integration/symplectic_euler/include
/usr/trick/trick_source/er7_utils/integration/euler/include
/usr/trick/trick_source/er7_utils/integration/core/include
/usr/trick/trick_source/er7_utils/integration/abm4/include
/usr/trick/trick_source/er7_utils/integration/rk2_midpoint/include
/usr/trick/trick_source/er7_utils/integration/rkf78/include
/usr/trick/trick_source/er7_utils/integration/nl2/include
/usr/trick/trick_source/er7_utils/integration/rkf45/include
/usr/trick/trick_source/er7_utils/trick/integration/include
/usr/trick/trick_source/er7_utils/trick/include
/usr/trick/trick_source/er7_utils/interface/include
/usr/trick/trick_source/er7_utils/math/include

%changelog
* Fri Jan 23 2026 Sean Harmeyer <sean.g.harmeyer@nasa.gov>
- Trick 25.0.2
