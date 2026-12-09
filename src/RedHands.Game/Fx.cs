namespace RedHands.Game;

/// <summary>
/// Q32.32 signed fixed point. The TypeScript implementation in
/// web/src/sim/fx.ts performs the identical operations on BigInt, so a given
/// input log produces identical raw values in both runtimes.
/// Multiplication and division use 128-bit intermediates in C# and BigInt in
/// TS; both truncate the same way (shift floors, division truncates toward 0).
/// </summary>
public readonly struct Fx : IEquatable<Fx>, IComparable<Fx>
{
    public const int FractionBits = 32;
    public const long One = 1L << 32;

    public readonly long Raw;

    public Fx(long raw) => Raw = raw;

    public static readonly Fx Zero = new(0);

    public static Fx From(int v) => new((long)v * One);

    public static Fx FromMilli(int milli) => new((long)milli * One / 1000);

    /// <summary>num/den with 32 fractional bits, truncating like BigInt division.</summary>
    public static Fx Ratio(long num, long den) => new((long)(((Int128)num * One) / den));

    public static Fx operator +(Fx a, Fx b) => new(a.Raw + b.Raw);
    public static Fx operator -(Fx a, Fx b) => new(a.Raw - b.Raw);
    public static Fx operator -(Fx a) => new(-a.Raw);
    public static Fx operator *(Fx a, Fx b) => new((long)(((Int128)a.Raw * b.Raw) >> FractionBits));
    public static Fx operator /(Fx a, Fx b) => new((long)(((Int128)a.Raw << FractionBits) / b.Raw));

    public static bool operator <(Fx a, Fx b) => a.Raw < b.Raw;
    public static bool operator >(Fx a, Fx b) => a.Raw > b.Raw;
    public static bool operator <=(Fx a, Fx b) => a.Raw <= b.Raw;
    public static bool operator >=(Fx a, Fx b) => a.Raw >= b.Raw;
    public static bool operator ==(Fx a, Fx b) => a.Raw == b.Raw;
    public static bool operator !=(Fx a, Fx b) => a.Raw != b.Raw;

    public bool Equals(Fx other) => Raw == other.Raw;
    public override bool Equals(object? obj) => obj is Fx f && f.Raw == Raw;
    public override int GetHashCode() => Raw.GetHashCode();
    public int CompareTo(Fx other) => Raw.CompareTo(other.Raw);

    public override string ToString() =>
        (Raw / 4294967296.0).ToString("0.000", System.Globalization.CultureInfo.InvariantCulture);
}
