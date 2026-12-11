# Packages the tools, libraries, and headers used to build Trick simulations.
class Trick < Formula
  desc "Simulation development framework"
  homepage "https://github.com/nasa/trick"
  url "https://github.com/nasa/trick/archive/refs/tags/25.2.0.tar.gz"
  sha256 "8fb4e43814795a6738ca58391bdd8209a10e9f64e5805ea9c6820d4c2d044a8f"
  license "NASA-1.3"
  head "https://github.com/nasa/trick.git", branch: "master"

  bottle do
    root_url "https://github.com/nasa/trick/releases/download/25.1.1"
    sha256 cellar: :any, arm64_tahoe:   "40769056581800d9a3bbb8642513971cf02a46bb7818012d98ef2c93c4d2898f"
    sha256 cellar: :any, arm64_sequoia: "ee0b3fb826156ab141e538b26b36f9a2e3146c4d8727ecf5bdc444d84883ad90"
  end

  depends_on "maven" => :build
  depends_on arch: :arm64
  depends_on "bison"
  depends_on "flex"
  depends_on "gsl"
  depends_on "hdf5"
  depends_on "libaec"
  depends_on "libx11"
  depends_on "libxt"
  depends_on "llvm@23"
  depends_on :macos
  depends_on "openjdk"
  depends_on "perl"
  depends_on "python"
  depends_on "swig"
  depends_on "udunits"
  depends_on "zlib"

  uses_from_macos "libxml2"

  def install
    args = [
      "--with-gsl=#{formula_opt_prefix("gsl")}",
      "--with-hdf5=#{formula_opt_prefix("hdf5")}",
      "--with-llvm=#{formula_opt_prefix("llvm@23")}",
      "--with-python=#{formula_opt_bin("python")}",
      "--with-udunits=#{formula_opt_prefix("udunits")}",
    ]

    system "./configure", *args, *std_configure_args
    system "make", "-j#{ENV.make_jobs}"

    bin.install Dir["bin/*"] if File.directory?("bin")
    lib.install Dir["lib/*"] if File.directory?("lib")
    include.install Dir["include/*"] if File.directory?("include")
    share.install Dir["share/*"] if File.directory?("share")
    libexec.install Dir["libexec/*"] if File.directory?("libexec")

    # Preserve the er7_utils include paths used by Trick's public integrator headers.
    Dir["trick_source/er7_utils/**/include/*.hh"].each do |header|
      (prefix/File.dirname(header)).install header
    end

    inreplace pkgshare/"makefiles/config_user.mk" do |s|
      # Fix hardcoded shim tool paths in installed config file
      s.gsub! %r{#{HOMEBREW_SHIMS_PATH}/[^/]+/}o, ""
      # Replace javac with homebrew openjdk javac path
      s.gsub! "javac", "#{formula_opt_bin("openjdk")}/javac"
    end

    # Fix HDF5 library paths to include libaec for libsz
    inreplace(
      pkgshare/"makefiles/Makefile.common",
      "HDF5_LIB := -L$(HDF5)/lib -lhdf5_hl -lhdf5 -lsz",
      "HDF5_LIB := -L$(HDF5)/lib -L#{formula_opt_lib("libaec")} -lhdf5_hl -lhdf5 -lsz",
    )
  end

  test do
    output = shell_output("#{bin}/trick-CP --help", 1)
    assert_match "Trick Configuration Processor", output
    assert_path_exists bin/"trick-gxplot"

    (testpath/"integrator.cpp").write <<~CPP
      #include "trick/RK4_Integrator.hh"
      static_assert(sizeof(er7_utils::RK4IntegratorConstructor) > 0, "expected ER7 support");
    CPP
    cxxflags = shell_output("#{bin}/trick-config --cxxflags").split
    system ENV.cxx, "-std=c++17", *cxxflags, "-fsyntax-only", "integrator.cpp"
  end
end
