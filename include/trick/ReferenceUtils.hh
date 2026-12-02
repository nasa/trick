#ifndef REFERENCE_UTILS_HH
#define REFERENCE_UTILS_HH

/*
    PURPOSE: ( Provides helper functions for working with REF2. )
*/

#include "trick/reference.h"

namespace Trick
{

    class ReferenceUtils
    {
        public:
            // Returns true when ref represents an access that went through an STL container:
            //   stl_present == 1  (STL indexed somewhere in the path, e.g. xxx[2].yyy.www)
            //   OR attr->type == TRICK_STL with the reference ending in ']' (e.g. vec[0])
            static bool is_stl_ref(const REF2* ref);

            // Returns the effective TRICK_TYPE for value interpretation:
            //   TRICK_STL whose reference ends with ']' -> attr->stl_elem_type
            //   everything else                         -> attr->type
            static TRICK_TYPE effective_trick_type(const REF2* ref);

            // Returns the effective byte size for buffer allocation / copying:
            //   TRICK_STL whose reference ends with ']' -> sizeof(stl_elem_type)
            //   everything else                         -> attr->size
            static size_t effective_trick_size(const REF2* ref);

            // Returns the integer TRICK_TYPE matching an enum's underlying type:
            //   width from attr->size, signedness from TRICK_ENUM_UNSIGNED in the ENUM_ATTR mods
            static TRICK_TYPE enum_underlying_type(const ATTRIBUTES* attr);

            // Returns the effective TRICK_TYPE with non-int sized enums resolved to their underlying type:
            //   TRICK_ENUMERATED STL element without enum attributes -> TRICK_ENUMERATED (read as int)
            //   TRICK_ENUMERATED of size 4 bytes                     -> TRICK_ENUMERATED (read as int)
            //   TRICK_ENUMERATED of size 1, 2, or 8 bytes            -> enum_underlying_type(attr)
            //   everything else                                      -> effective_trick_type(ref)
            static TRICK_TYPE effective_data_type(const REF2* ref);

            // Formats the enum value at address into buf as a number in the type from effective_data_type(ref).
            // Returns the snprintf result.
            static int format_enum_value(char* buf, size_t buf_size, const REF2* ref, const void* address);

            // Returns the enum value at address as a double, read in the type from effective_data_type(ref).
            // Used to apply units conversion to enum values.
            static double enum_value_as_double(const REF2* ref, const void* address);
    };

} // namespace Trick

#endif // REFERENCE_UTILS_HH
